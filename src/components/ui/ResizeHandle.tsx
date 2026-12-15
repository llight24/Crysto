import { useCallback, useEffect, useRef, useState } from "react";

interface ResizeHandleProps {
  /** Called with deltaX in pixels since pointerdown */
  onResize: (deltaX: number) => void;
  onResizeEnd?: () => void;
  onDraggingChange?: (dragging: boolean) => void;
  ariaLabel?: string;
  variant?: "hairline" | "gutter";
}

/**
 * Clean vertical resize divider.
 * - "hairline": 1px border line with a 7px invisible hit area.
 * - "gutter": 12px floating-island gap with a subtle centered pill on hover/drag.
 */
export function ResizeHandle({
  onResize,
  onResizeEnd,
  onDraggingChange,
  ariaLabel = "拖动调整宽度",
  variant = "hairline",
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const lastXRef = useRef(0);
  const onResizeRef = useRef(onResize);
  const onResizeEndRef = useRef(onResizeEnd);
  const onDraggingChangeRef = useRef(onDraggingChange);

  onResizeRef.current = onResize;
  onResizeEndRef.current = onResizeEnd;
  onDraggingChangeRef.current = onDraggingChange;

  const handlePointerMove = useCallback((e: PointerEvent) => {
    const dx = e.clientX - lastXRef.current;
    if (dx !== 0) {
      lastXRef.current = e.clientX;
      onResizeRef.current(dx);
    }
  }, []);

  const handlePointerUp = useCallback(() => {
    setDragging(false);
    onDraggingChangeRef.current?.(false);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    onResizeEndRef.current?.();
  }, []);

  useEffect(() => {
    if (!dragging) return;
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragging, handlePointerMove, handlePointerUp]);

  if (variant === "gutter") {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ariaLabel}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onPointerDown={(e) => {
          e.preventDefault();
          lastXRef.current = e.clientX;
          setDragging(true);
          onDraggingChangeRef.current?.(true);
          document.body.style.cursor = "col-resize";
          document.body.style.userSelect = "none";
        }}
        className="relative flex w-[12px] shrink-0 cursor-col-resize select-none items-center justify-center z-10"
      >
        <span
          aria-hidden="true"
          className="h-[36px] w-[3px] rounded-full"
          style={{
            backgroundColor:
              dragging || hovered ? "var(--accent)" : "transparent",
            transition: dragging ? "none" : "background-color 120ms ease",
          }}
        />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onPointerDown={(e) => {
        e.preventDefault();
        lastXRef.current = e.clientX;
        setDragging(true);
        onDraggingChangeRef.current?.(true);
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
      }}
      className="relative w-[1px] shrink-0 cursor-col-resize select-none z-10"
      style={{
        backgroundColor:
          dragging || hovered ? "var(--accent)" : "var(--border-subtle)",
        transition: dragging ? "none" : "background-color 120ms ease",
      }}
    >
      {/* Generous invisible hit area so 1px border is effortless to grab */}
      <div className="absolute inset-y-0 -left-[3px] -right-[3px] cursor-col-resize" />
    </div>
  );
}
