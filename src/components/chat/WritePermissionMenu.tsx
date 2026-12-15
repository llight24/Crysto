import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, Shield, ShieldCheck, ShieldOff } from "lucide-react";
import type { WritePermissionMode } from "../../types/model";
import { useSettingsStore } from "../../store/useSettingsStore";

export const PERMISSION_OPTIONS: Array<{
  mode: WritePermissionMode;
  label: string;
  desc: string;
  hint: string;
}> = [
  {
    mode: "ask",
    label: "请求审阅",
    desc: "每次写入前都逐项确认",
    hint: "请求审阅：每处变更都需你确认后才会写入本地文件",
  },
  {
    mode: "auto",
    label: "自动审阅",
    desc: "安全动作自动接受，其余询问",
    hint: "自动审阅：新建笔记自动写入，修改与删除仍需你确认",
  },
  {
    mode: "full",
    label: "完全访问",
    desc: "不再询问，直接修改磁盘文件",
    hint: "完全访问：不再询问，AI 将直接修改本地磁盘文件",
  },
];

interface WritePermissionMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
}

const VIEWPORT_PAD = 8;
const OFFSET_GAP = 6;

export function WritePermissionMenu({
  open,
  onOpenChange,
  trigger,
}: WritePermissionMenuProps) {
  const { writePermission, setWritePermission } = useSettingsStore();

  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [side, setSide] = useState<"up" | "down">("up");
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null
  );

  const updatePosition = () => {
    const triggerEl = triggerWrapRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const tr = triggerEl.getBoundingClientRect();
    const mr = menuEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = tr.left;
    if (left + mr.width > vw - VIEWPORT_PAD) {
      left = vw - mr.width - VIEWPORT_PAD;
    }
    if (left < VIEWPORT_PAD) {
      left = VIEWPORT_PAD;
    }

    let nextSide: "up" | "down" = "up";
    let top = tr.top - mr.height - OFFSET_GAP;
    if (top < VIEWPORT_PAD) {
      top = Math.min(vh - mr.height - VIEWPORT_PAD, tr.bottom + OFFSET_GAP);
      nextSide = "down";
    }

    setSide(nextSide);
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
  }, [mounted, open]);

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

  return (
    <div ref={triggerWrapRef} className="relative inline-flex shrink-0">
      {trigger}

      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="写入权限"
            data-side={side}
            data-state={visible && coords ? "open" : "closed"}
            className="crysto-popover fixed z-50 flex w-[244px] flex-col gap-[3px] rounded-[16px] border p-[6px] select-none"
            style={{
              left: coords ? `${coords.left}px` : "-9999px",
              top: coords ? `${coords.top}px` : "-9999px",
              visibility: coords ? "visible" : "hidden",
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <div
              className="px-[10px] pt-[5px] pb-[4px] text-[11px] font-medium"
              style={{ color: "var(--text-tertiary)" }}
            >
              写入权限
            </div>

            {PERMISSION_OPTIONS.map((opt) => {
              const active = opt.mode === writePermission;
              const isDanger = opt.mode === "full";
              return (
                <button
                  key={opt.mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setWritePermission(opt.mode);
                    onOpenChange(false);
                  }}
                  className="flex w-full items-start gap-[10px] rounded-[10px] px-[10px] py-[8px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: active
                      ? "var(--bg-surface)"
                      : undefined,
                    boxShadow: active ? "var(--shadow-island)" : undefined,
                  }}
                >
                  <div className="mt-[2px] shrink-0">
                    {opt.mode === "full" ? (
                      <ShieldOff
                        className="h-[14px] w-[14px]"
                        style={{ color: "var(--del-text)" }}
                      />
                    ) : opt.mode === "auto" ? (
                      <ShieldCheck
                        className="h-[14px] w-[14px]"
                        style={{
                          color: active
                            ? "var(--accent)"
                            : "var(--text-secondary)",
                        }}
                      />
                    ) : (
                      <Shield
                        className="h-[14px] w-[14px]"
                        style={{
                          color: active
                            ? "var(--accent)"
                            : "var(--text-secondary)",
                        }}
                      />
                    )}
                  </div>

                  <div className="flex flex-1 flex-col min-w-0">
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{
                        color: isDanger
                          ? "var(--del-text)"
                          : active
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                      }}
                    >
                      {opt.label}
                    </span>
                    <span
                      className="text-[11px] leading-[15px] mt-[1px]"
                      style={{
                        color: isDanger
                          ? "var(--del-text)"
                          : "var(--text-tertiary)",
                        opacity: isDanger ? 0.78 : 1,
                      }}
                    >
                      {opt.desc}
                    </span>
                  </div>

                  {active && (
                    <Check
                      className="mt-[2px] h-[14px] w-[14px] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
