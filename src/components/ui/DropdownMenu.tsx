import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";

export interface DropdownMenuItem {
  id: string;
  label: string;
  desc?: string;
  icon?: ReactNode;
  dotColor?: string;
  danger?: boolean;
  dividerBefore?: boolean;
}

interface DropdownMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  headerLabel?: string;
  items: DropdownMenuItem[];
  activeId?: string | null;
  onSelect: (id: string) => void;
  direction?: "down" | "up";
  align?: "left" | "right";
  widthClass?: string;
}

const VIEWPORT_PAD = 8;
const OFFSET_GAP = 5;

export function DropdownMenu({
  open,
  onOpenChange,
  trigger,
  headerLabel,
  items,
  activeId,
  onSelect,
  direction = "down",
  align = "left",
  widthClass = "w-[232px]",
}: DropdownMenuProps) {
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const unmountTimerRef = useRef<number | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [resolvedSide, setResolvedSide] = useState<"up" | "down">(direction);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null
  );

  const updatePosition = () => {
    const triggerEl = triggerWrapRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const tr = triggerEl.getBoundingClientRect();
    const mr = menuEl.getBoundingClientRect();
    const menuW = menuEl.offsetWidth || mr.width;
    const menuH = menuEl.offsetHeight || mr.height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Horizontal alignment with automatic anti-clipping translation
    let left = align === "right" ? tr.right - menuW : tr.left;
    if (left + menuW > vw - VIEWPORT_PAD) {
      left = vw - menuW - VIEWPORT_PAD;
    }
    if (left < VIEWPORT_PAD) {
      left = VIEWPORT_PAD;
    }

    // Vertical placement with automatic flip if clipped
    let side: "up" | "down" = direction;
    let top =
      direction === "up"
        ? tr.top - menuH - OFFSET_GAP
        : tr.bottom + OFFSET_GAP;

    if (direction === "up" && top < VIEWPORT_PAD) {
      top = Math.min(vh - menuH - VIEWPORT_PAD, tr.bottom + OFFSET_GAP);
      side = "down";
    } else if (direction === "down" && top + menuH > vh - VIEWPORT_PAD) {
      top = Math.max(VIEWPORT_PAD, tr.top - menuH - OFFSET_GAP);
      side = "up";
    }

    // If a transformed ancestor (e.g. a dialog mid-transition) acts as the fixed containing block,
    // convert viewport coordinates into that containing block's coordinate space.
    const host = menuEl.parentElement;
    if (host && host !== document.body && window.getComputedStyle(host).transform !== "none") {
      const hr = host.getBoundingClientRect();
      left -= hr.left + host.clientLeft;
      top -= hr.top + host.clientTop;
    }

    setResolvedSide(side);
    setCoords({ left: Math.round(left), top: Math.round(top) });
  };

  useEffect(() => {
    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
    if (open) {
      setMounted(true);
    } else {
      setVisible(false);
      unmountTimerRef.current = window.setTimeout(() => {
        setMounted(false);
        setCoords(null);
        unmountTimerRef.current = null;
      }, 160);
    }
    return () => {
      if (unmountTimerRef.current !== null) {
        window.clearTimeout(unmountTimerRef.current);
      }
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(() => {
      setVisible(true);
    });
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, open, align, direction, items.length]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerWrapRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onOpenChange(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, onOpenChange]);

  // Portal into closest <dialog> when inside a top-layer modal, else document.body
  const portalTarget =
    (triggerWrapRef.current?.closest("dialog") as HTMLElement | null) ??
    document.body;

  return (
    <div ref={triggerWrapRef} className="relative inline-flex">
      {trigger}

      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-side={resolvedSide}
            data-state={visible && coords ? "open" : "closed"}
            className={`crysto-popover fixed ${widthClass} z-50 flex flex-col gap-[1px] rounded-[10px] border p-[4px] select-none`}
            style={{
              left: coords ? `${coords.left}px` : "-9999px",
              top: coords ? `${coords.top}px` : "-9999px",
              visibility: coords ? "visible" : "hidden",
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {headerLabel && (
              <div className="pt-[5px] pr-[8px] pb-[4px] pl-[8px]">
                <span
                  className="text-[9px] font-semibold"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {headerLabel}
                </span>
              </div>
            )}

            {items.map((item) => {
              const isActive = item.id === activeId;
              const isHovered = item.id === hoveredId;

              return (
                <div key={item.id} className="flex flex-col">
                  {item.dividerBefore && (
                    <div className="px-[2px] py-[3px]">
                      <div
                        className="h-[1px] w-full"
                        style={{ backgroundColor: "var(--border-subtle)" }}
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      onSelect(item.id);
                      onOpenChange(false);
                    }}
                    className="flex min-h-[30px] w-full items-center gap-[8px] rounded-[6px] px-[8px] py-[5px] text-left cursor-pointer transition-colors"
                    style={{
                      backgroundColor: isActive
                        ? "var(--bg-surface)"
                        : isHovered
                          ? "var(--bg-hover)"
                          : "transparent",
                    }}
                  >
                    {item.dotColor && (
                      <span
                        className="h-[6px] w-[6px] rounded-full shrink-0"
                        style={{ backgroundColor: item.dotColor }}
                      />
                    )}

                    {item.icon && (
                      <span
                        className="flex h-[12px] w-[12px] shrink-0 items-center justify-center"
                        style={{
                          color: item.danger
                            ? "var(--del)"
                            : isActive
                              ? "var(--accent-text)"
                              : "var(--text-tertiary)",
                        }}
                      >
                        {item.icon}
                      </span>
                    )}

                    <div className="flex flex-1 flex-col min-w-0">
                      <span
                        className="truncate text-[11.5px] font-medium leading-tight"
                        style={{
                          color: item.danger
                            ? "var(--del)"
                            : isActive
                              ? "var(--text-primary)"
                              : "var(--text-secondary)",
                        }}
                      >
                        {item.label}
                      </span>
                      {item.desc && (
                        <span
                          className="truncate text-[9.5px] leading-snug mt-[1px]"
                          style={{
                            color: item.danger
                              ? "#A9605F"
                              : "var(--text-tertiary)",
                          }}
                        >
                          {item.desc}
                        </span>
                      )}
                    </div>

                    {isActive && (
                      <Check
                        className="h-[11px] w-[11px] shrink-0"
                        style={{
                          color: item.danger
                            ? "var(--del)"
                            : "var(--accent-text)",
                        }}
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>,
          portalTarget
        )}
    </div>
  );
}
