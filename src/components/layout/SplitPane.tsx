import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ResizeHandle } from "../ui/ResizeHandle";

interface SplitPaneProps {
  left: ReactNode;
  right: ReactNode;
  rightCollapsed?: boolean;
  initialLeftPercent?: number;
  minLeftPx?: number;
  minRightPx?: number;
  storageKey?: string;
}

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function SplitPane({
  left,
  right,
  rightCollapsed = false,
  initialLeftPercent = 42,
  minLeftPx = 580,
  minRightPx = 460,
  storageKey = "crysto:split-main",
}: SplitPaneProps) {
  const [leftPercent, setLeftPercent] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved >= 20 && saved <= 80) return saved;
    } catch {
      // ignore
    }
    return initialLeftPercent;
  });
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const clampPercent = useCallback(
    (pct: number, totalWidth: number) => {
      if (totalWidth <= 0) return pct;
      const minPct = Math.min(50, (minLeftPx / totalWidth) * 100);
      const maxPct = Math.max(minPct, 100 - (minRightPx / totalWidth) * 100);
      return Math.min(maxPct, Math.max(minPct, pct));
    },
    [minLeftPx, minRightPx]
  );

  // Re-clamp smoothly whenever the window resizes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        setLeftPercent((prev) => clampPercent(prev, w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clampPercent]);

  const handleResize = (deltaX: number) => {
    if (!containerRef.current) return;
    const width = containerRef.current.getBoundingClientRect().width;
    if (width <= 0) return;
    setLeftPercent((prev) => clampPercent(prev + (deltaX / width) * 100, width));
  };

  const handleResizeEnd = () => {
    try {
      localStorage.setItem(storageKey, String(leftPercent));
    } catch {
      // ignore
    }
  };

  const rightPercent = 100 - leftPercent;

  return (
    <div
      ref={containerRef}
      className="relative flex flex-1 min-h-0 w-full overflow-hidden"
    >
      <div
        className="flex flex-col min-w-0 h-full overflow-hidden shrink-0"
        style={{
          width: rightCollapsed ? "100%" : `${leftPercent}%`,
          transition: dragging ? "none" : `width 240ms ${EASE}`,
        }}
      >
        {left}
      </div>

      {/* Hairline resize divider smoothly fades out when right panel collapses */}
      <div
        className="flex h-full shrink-0 overflow-hidden"
        style={{
          width: rightCollapsed ? "0px" : "1px",
          opacity: rightCollapsed ? 0 : 1,
          pointerEvents: rightCollapsed ? "none" : "auto",
          transition: dragging
            ? "none"
            : `width 240ms ${EASE}, opacity 160ms ease`,
        }}
      >
        <ResizeHandle
          onResize={handleResize}
          onResizeEnd={handleResizeEnd}
          onDraggingChange={setDragging}
          ariaLabel="调整左右主面板宽度"
        />
      </div>

      {/* Right panel slides smoothly to 0 width & fades out */}
      <div
        aria-hidden={rightCollapsed}
        className="flex flex-col min-w-0 h-full overflow-hidden shrink-0"
        style={{
          width: rightCollapsed ? "0%" : `calc(${rightPercent}% - 1px)`,
          opacity: rightCollapsed ? 0 : 1,
          pointerEvents: rightCollapsed ? "none" : "auto",
          transition: dragging
            ? "none"
            : `width 240ms ${EASE}, opacity 180ms ease`,
        }}
      >
        {right}
      </div>
    </div>
  );
}
