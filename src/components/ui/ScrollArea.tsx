import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface ScrollAreaProps {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  hideDelayMs?: number;
}

/**
 * Overlay scrollbar matching Crysto.pen SCROLLBAR spec:
 * - Zero layout/width impact on children (floating overlay rail)
 * - Default: 4px thumb (#464C58) on transparent track
 * - Hover/Drag: 6px thumb (#5A616E) on #15171C rounded track
 * - Auto-hides smoothly 3s after scrolling stops
 */
export function ScrollArea({
  children,
  className = "",
  viewportClassName = "",
  hideDelayMs = 3000,
}: ScrollAreaProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{ startY: number; startScrollTop: number } | null>(null);

  const [thumbHeight, setThumbHeight] = useState(0);
  const [thumbTop, setThumbTop] = useState(0);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setVisible(false);
    }, hideDelayMs);
  }, [clearHideTimer, hideDelayMs]);

  const recalc = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const { clientHeight, scrollHeight, scrollTop } = el;
    const overflow = scrollHeight > clientHeight + 1;
    setHasOverflow(overflow);
    if (!overflow) {
      setThumbHeight(0);
      setThumbTop(0);
      setVisible(false);
      return;
    }

    const trackHeight = Math.max(0, clientHeight - 6); // 3px top + 3px bottom padding
    const ratio = clientHeight / scrollHeight;
    const nextThumbH = Math.max(28, Math.round(trackHeight * ratio));
    const maxScroll = scrollHeight - clientHeight;
    const maxThumbTop = Math.max(0, trackHeight - nextThumbH);
    const nextTop =
      maxScroll > 0 ? Math.round((scrollTop / maxScroll) * maxThumbTop) : 0;

    setThumbHeight(nextThumbH);
    setThumbTop(nextTop);
  }, []);

  const showAndScheduleHide = useCallback(() => {
    recalc();
    const el = viewportRef.current;
    if (el && el.scrollHeight > el.clientHeight + 1) {
      setVisible(true);
      if (!hovered && !dragging) {
        scheduleHide();
      }
    }
  }, [recalc, hovered, dragging, scheduleHide]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    recalc();

    const ro = new ResizeObserver(() => recalc());
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }

    const mo = new MutationObserver(() => recalc());
    mo.observe(el, { childList: true, subtree: true });

    return () => {
      ro.disconnect();
      mo.disconnect();
      clearHideTimer();
    };
  }, [recalc, clearHideTimer]);

  // Keep visible while hovered or dragging; start 3s hide timer on leave/release
  useEffect(() => {
    if (hovered || dragging) {
      clearHideTimer();
      if (hasOverflow) setVisible(true);
    } else if (visible) {
      scheduleHide();
    }
  }, [hovered, dragging, hasOverflow, visible, clearHideTimer, scheduleHide]);

  const handleThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = viewportRef.current;
    if (!el) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startScrollTop: el.scrollTop };
    setDragging(true);
  };

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !viewportRef.current) return;
    const el = viewportRef.current;
    const trackHeight = Math.max(1, el.clientHeight - 6);
    const maxThumbTop = Math.max(1, trackHeight - thumbHeight);
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const dy = e.clientY - dragRef.current.startY;
    el.scrollTop = dragRef.current.startScrollTop + (dy / maxThumbTop) * maxScroll;
  };

  const handleThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = viewportRef.current;
    if (!el || e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    const ratio = Math.min(1, Math.max(0, (clickY - thumbHeight / 2) / Math.max(1, rect.height - thumbHeight)));
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
    showAndScheduleHide();
  };

  const isExpanded = hovered || dragging;

  return (
    <div className={`relative flex flex-col min-h-0 overflow-hidden ${className}`}>
      <div
        ref={viewportRef}
        onScroll={showAndScheduleHide}
        onWheel={showAndScheduleHide}
        className={`crysto-scroll-viewport flex-1 min-h-0 overflow-y-auto ${viewportClassName}`}
      >
        {children}
      </div>

      {/* Floating Overlay Scrollbar Rail (0px impact on content width) */}
      {hasOverflow && (
        <div
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={handleTrackClick}
          className="absolute right-[2px] top-[3px] bottom-[3px] z-20 flex w-[14px] justify-center"
          style={{
            opacity: visible || isExpanded ? 1 : 0,
            pointerEvents: visible || isExpanded ? "auto" : "none",
            transition: "opacity 280ms ease",
          }}
        >
          {/* Track: transparent 4px default, #15171C 6px hover */}
          <div
            className="relative h-full rounded-full"
            style={{
              width: isExpanded ? "6px" : "4px",
              backgroundColor: isExpanded
                ? "var(--scrollbar-track-hover)"
                : "transparent",
              transition: "width 140ms ease, background-color 140ms ease",
            }}
          >
            {/* Thumb: #464C58 4px default, #5A616E 6px hover */}
            <div
              onPointerDown={handleThumbPointerDown}
              onPointerMove={handleThumbPointerMove}
              onPointerUp={handleThumbPointerUp}
              onPointerCancel={handleThumbPointerUp}
              className="absolute left-0 right-0 rounded-full cursor-pointer"
              style={{
                top: `${thumbTop}px`,
                height: `${thumbHeight}px`,
                backgroundColor: isExpanded
                  ? "var(--scrollbar-thumb-hover)"
                  : "var(--scrollbar-thumb)",
                transition: dragging ? "none" : "background-color 140ms ease",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
