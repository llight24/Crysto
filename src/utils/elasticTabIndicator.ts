// Elastic Tab Indicator: dual mass=1 damped springs (leading hard spring + trailing soft spring)
// Driven via WAAPI keyframes on .eti-bar and synced in rAF for tab color/scale/weight + page overshoot slide/fade.

const SETTLE_MS = 850;
const SUBSTEP_SEC = 1 / 240;
const KEYFRAME_COUNT = 102;

export interface ElasticTabOptions {
  leadStiffness?: number;
  leadDamping?: number;
  trailStiffness?: number;
  trailDamping?: number;
  pages?: HTMLElement | null;
  timeScale?: number;
  ignoreReducedMotion?: boolean;
}

export interface ElasticTabController {
  select: (index: number, opts?: { instant?: boolean }) => void;
  syncLayout: () => void;
  destroy: () => void;
}

interface SpringSample {
  xL: number;
  vL: number;
  xR: number;
  vR: number;
}

export function elasticTabIndicator(
  tablist: HTMLElement,
  {
    leadStiffness = 300,
    leadDamping = 20,
    trailStiffness = 90,
    trailDamping = 17,
    pages = null,
    timeScale = 1,
    ignoreReducedMotion = false,
  }: ElasticTabOptions = {}
): ElasticTabController {
  const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
  const bar = tablist.querySelector<HTMLElement>(".eti-bar");
  if (!tabs.length || !bar) {
    return { select() {}, syncLayout() {}, destroy() {} };
  }

  const track = pages?.querySelector<HTMLElement>(".eti-track") ?? null;
  const pageNodes = pages
    ? Array.from(pages.querySelectorAll<HTMLElement>(".eti-page"))
    : [];
  const reducedQuery =
    typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-reduced-motion: reduce)")
      : null;
  const isReduced = () =>
    !ignoreReducedMotion && Boolean(reducedQuery?.matches);

  let activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.getAttribute("aria-selected") === "true")
  );
  let curL = 0;
  let curR = 0;
  let velL = 0;
  let velR = 0;
  const currentScale =
    Number.isFinite(timeScale) && timeScale > 0 ? timeScale : 1;
  let activeAnim: Animation | null = null;
  let activeSamples: SpringSample[] | null = null;
  let rafId = 0;
  let destroyed = false;

  tablist.setAttribute("data-eti-ready", "");

  function measureMetrics() {
    const rects = tabs.map((tab) => {
      const l = tab.offsetLeft;
      const w = tab.offsetWidth;
      return { left: l, width: w, right: l + w, center: l + w / 2 };
    });
    return { rects, centers: rects.map((r) => r.center) };
  }

  function interpolateIndex(center: number, centers: number[]): number {
    if (centers.length <= 1) return 0;
    if (center <= centers[0]) {
      const span = centers[1] - centers[0] || 1;
      return (center - centers[0]) / span;
    }
    const last = centers.length - 1;
    if (center >= centers[last]) {
      const span = centers[last] - centers[last - 1] || 1;
      return last + (center - centers[last]) / span;
    }
    for (let i = 0; i < last; i++) {
      if (center >= centers[i] && center <= centers[i + 1]) {
        const span = centers[i + 1] - centers[i] || 1;
        return i + (center - centers[i]) / span;
      }
    }
    return activeIndex;
  }

  function applyLinkage(p: number) {
    tabs.forEach((tab, k) => {
      const w = Math.max(0, 1 - Math.abs(k - p));
      const pct = (w * 100).toFixed(2);
      tab.style.color = `color-mix(in srgb, var(--accent-text) ${pct}%, var(--text-secondary))`;
      const label = tab.querySelector<HTMLElement>(".eti-label");
      if (label) {
        label.style.scale = (1 + 0.08 * w).toFixed(4);
        label.style.fontWeight = w > 0.5 ? "600" : "500";
      }
    });

    if (track) {
      track.style.translate = `${(-p * 100).toFixed(4)}% 0px`;
    }
    pageNodes.forEach((node, k) => {
      const op = Math.max(0, 1 - Math.abs(k - p));
      node.style.opacity = op.toFixed(4);
      node.inert = op <= 0.01;
    });
  }

  function readLiveEdgeState(): [number, number, number, number] {
    if (!activeAnim || !activeSamples || activeAnim.playState === "idle") {
      return [curL, velL, curR, velR];
    }
    const tSec = Math.max(
      0,
      Math.min(SETTLE_MS / 1000, (Number(activeAnim.currentTime) || 0) / 1000)
    );
    const idxFloat = (tSec / (SETTLE_MS / 1000)) * (activeSamples.length - 1);
    const i0 = Math.min(activeSamples.length - 1, Math.floor(idxFloat));
    const i1 = Math.min(activeSamples.length - 1, i0 + 1);
    const frac = idxFloat - i0;
    const a = activeSamples[i0];
    const b = activeSamples[i1];
    return [
      a.xL + (b.xL - a.xL) * frac,
      a.vL + (b.vL - a.vL) * frac,
      a.xR + (b.xR - a.xR) * frac,
      a.vR + (b.vR - a.vR) * frac,
    ];
  }

  function stopAnim() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (activeAnim) {
      const anim = activeAnim;
      activeAnim = null;
      activeSamples = null;
      anim.cancel();
    }
  }

  function buildDualSpringSamples(
    fromL: number,
    fromVL: number,
    fromR: number,
    fromVR: number,
    targetL: number,
    targetR: number
  ): SpringSample[] {
    const movingRight = (targetL + targetR) / 2 >= (fromL + fromR) / 2;
    const [kL, dL] = movingRight
      ? [trailStiffness, trailDamping]
      : [leadStiffness, leadDamping];
    const [kR, dR] = movingRight
      ? [leadStiffness, leadDamping]
      : [trailStiffness, trailDamping];

    const totalSubsteps = Math.round(SETTLE_MS / 1000 / SUBSTEP_SEC);
    const samples: SpringSample[] = [
      { xL: fromL, vL: fromVL, xR: fromR, vR: fromVR },
    ];
    let xL = fromL;
    let vL = fromVL;
    let xR = fromR;
    let vR = fromVR;

    const stride = totalSubsteps / (KEYFRAME_COUNT - 1);
    let nextSampleStep = stride;

    for (let step = 1; step <= totalSubsteps; step++) {
      // Symplectic Euler integration with mass = 1
      const aL = -kL * (xL - targetL) - dL * vL;
      const aR = -kR * (xR - targetR) - dR * vR;
      vL += aL * SUBSTEP_SEC;
      vR += aR * SUBSTEP_SEC;
      xL += vL * SUBSTEP_SEC;
      xR += vR * SUBSTEP_SEC;

      if (step >= nextSampleStep - 1e-6 || step === totalSubsteps) {
        samples.push({ xL, vL, xR, vR });
        nextSampleStep += stride;
      }
    }

    // Pin final sample cleanly to exact target
    samples[samples.length - 1] = {
      xL: targetL,
      vL: 0,
      xR: targetR,
      vR: 0,
    };
    return samples;
  }

  function snapTo(index: number) {
    stopAnim();
    const { rects } = measureMetrics();
    const rect = rects[index];
    if (!rect) return;
    curL = rect.left;
    curR = rect.right;
    velL = 0;
    velR = 0;
    bar!.style.translate = `${curL.toFixed(2)}px 0px`;
    bar!.style.width = `${Math.max(0, curR - curL).toFixed(2)}px`;
    applyLinkage(index);
  }

  function select(index: number, { instant = false } = {}) {
    if (destroyed || index < 0 || index >= tabs.length) return;
    const prevIndex = activeIndex;
    activeIndex = index;

    if (instant || isReduced() || (prevIndex === index && !activeAnim)) {
      snapTo(index);
      return;
    }

    const [fromL, fromVL, fromR, fromVR] = readLiveEdgeState();
    stopAnim();

    const { rects, centers } = measureMetrics();
    const target = rects[index];
    if (!target) return;

    const samples = buildDualSpringSamples(
      fromL,
      fromVL,
      fromR,
      fromVR,
      target.left,
      target.right
    );
    activeSamples = samples;

    const keyframes: Keyframe[] = samples.map((s) => ({
      translate: `${s.xL.toFixed(2)}px 0px`,
      width: `${Math.max(8, s.xR - s.xL).toFixed(2)}px`,
    }));

    try {
      const anim = bar!.animate(keyframes, {
        duration: SETTLE_MS,
        easing: "linear",
        fill: "forwards",
      });
      anim.playbackRate = currentScale;
      activeAnim = anim;

      const tick = () => {
        if (destroyed || activeAnim !== anim) return;
        const [xL, vL, xR, vR] = readLiveEdgeState();
        curL = xL;
        velL = vL;
        curR = xR;
        velR = vR;
        const p = interpolateIndex((xL + xR) / 2, centers);
        applyLinkage(p);

        if (anim.playState === "finished") {
          curL = target.left;
          curR = target.right;
          velL = 0;
          velR = 0;
          bar!.style.translate = `${curL.toFixed(2)}px 0px`;
          bar!.style.width = `${Math.max(0, curR - curL).toFixed(2)}px`;
          applyLinkage(index);
          activeAnim = null;
          activeSamples = null;
          anim.cancel();
          rafId = 0;
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // Fallback if WAAPI is unavailable
      snapTo(index);
    }
  }

  // Initial placement without animation
  snapTo(activeIndex);

  const ro = new ResizeObserver(() => {
    if (!destroyed && !activeAnim) {
      snapTo(activeIndex);
    }
  });
  ro.observe(tablist);

  return {
    select,
    syncLayout: () => {
      if (!destroyed && !activeAnim) snapTo(activeIndex);
    },
    destroy: () => {
      destroyed = true;
      stopAnim();
      ro.disconnect();
      tablist.removeAttribute("data-eti-ready");
    },
  };
}
