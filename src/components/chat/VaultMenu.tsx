import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Folder,
  FolderPlus,
  PencilLine,
  Trash2,
} from "lucide-react";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useVaultStore } from "../../store/useVaultStore";
import { tauriApi } from "../../services/tauriApi";
import { ScrollArea } from "../ui/ScrollArea";

interface VaultMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
}

const VIEWPORT_PAD = 8;
const OFFSET_GAP = 6;

/**
 * 1:1 replica of Crysto.pen "Vault Menu Instance" (a2fFH5):
 * w=236, bg-panel, r=10, border-default, p=5, gap=1,
 * left-aligned drop-up popover with smooth entry/exit animation.
 */
export function VaultMenu({ open, onOpenChange, trigger }: VaultMenuProps) {
  const {
    settings,
    savedVaults,
    setVaultPath,
    removeSavedVault,
    renameSavedVault,
  } = useSettingsStore();
  const { refreshVault } = useVaultStore();

  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [resolvedSide, setResolvedSide] = useState<"up" | "down">("up");
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null
  );
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const activePath = settings.vaultPath;

  const updatePosition = () => {
    const triggerEl = triggerWrapRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const tr = triggerEl.getBoundingClientRect();
    const mr = menuEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Left-aligned to trigger; translate cleanly if clipped horizontally
    let left = tr.left;
    if (left + mr.width > vw - VIEWPORT_PAD) {
      left = vw - mr.width - VIEWPORT_PAD;
    }
    if (left < VIEWPORT_PAD) {
      left = VIEWPORT_PAD;
    }

    // Drop-up above trigger; flip below only if clipped at top
    let side: "up" | "down" = "up";
    let top = tr.top - mr.height - OFFSET_GAP;
    if (top < VIEWPORT_PAD) {
      top = Math.min(vh - mr.height - VIEWPORT_PAD, tr.bottom + OFFSET_GAP);
      side = "down";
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
      setRenamingPath(null);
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
    const raf = window.requestAnimationFrame(() => setVisible(true));
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, open, savedVaults.length, renamingPath]);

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
        if (renamingPath) {
          setRenamingPath(null);
        } else {
          onOpenChange(false);
        }
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, renamingPath, onOpenChange]);

  const handleSelectVault = async (path: string) => {
    if (path !== activePath) {
      await setVaultPath(path);
      await refreshVault(path);
    }
    onOpenChange(false);
  };

  const handleAddVault = async () => {
    onOpenChange(false);
    const picked = await tauriApi.pickVaultDirectory();
    if (picked) {
      await setVaultPath(picked);
      await refreshVault(picked);
    }
  };

  const startRename = (targetPath?: string) => {
    const pathToRename = targetPath ?? activePath;
    if (!pathToRename) return;
    const targetEntry = savedVaults.find((v) => v.path === pathToRename);
    setRenameDraft(
      targetEntry?.name ||
        pathToRename.split(/[\\/]/).filter(Boolean).pop() ||
        pathToRename
    );
    setRenamingPath(pathToRename);
  };

  const commitRename = () => {
    if (renamingPath && renameDraft.trim()) {
      renameSavedVault(renamingPath, renameDraft.trim());
    }
    setRenamingPath(null);
  };

  return (
    <div ref={triggerWrapRef} className="relative flex w-full">
      {trigger}

      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            data-side={resolvedSide}
            data-state={visible && coords ? "open" : "closed"}
            className="crysto-popover fixed z-50 flex w-[236px] flex-col gap-[1px] rounded-[10px] border p-[5px] select-none"
            style={{
              left: coords ? `${coords.left}px` : "-9999px",
              top: coords ? `${coords.top}px` : "-9999px",
              visibility: coords ? "visible" : "hidden",
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {/* Menu Head */}
            <div className="flex items-center pt-[5px] pr-[8px] pb-[4px] pl-[8px]">
              <span
                className="text-[9px] font-semibold tracking-[0.8px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                笔记库
              </span>
            </div>

            {/* Vault List */}
            <ScrollArea
              className="max-h-[210px]"
              viewportClassName="flex flex-col gap-[1px]"
            >
              {savedVaults.length === 0 ? (
                <div
                  className="px-[8px] py-[6px] text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  尚未添加任何笔记库
                </div>
              ) : (
                savedVaults.map((vault) => {
                  const isActive = vault.path === activePath;
                  const isRenamingThis = renamingPath === vault.path;

                  if (isRenamingThis) {
                    return (
                      <form
                        key={vault.path}
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename();
                        }}
                        className="flex h-[30px] w-full items-center gap-[8px] rounded-[6px] px-[8px]"
                        style={{ backgroundColor: "var(--bg-surface)" }}
                      >
                        <Folder
                          className="h-[12px] w-[12px] shrink-0"
                          style={{
                            color: isActive
                              ? "var(--accent-text)"
                              : "var(--text-tertiary)",
                          }}
                        />
                        <input
                          type="text"
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.stopPropagation();
                              setRenamingPath(null);
                            }
                          }}
                          placeholder="输入笔记库名称"
                          className="flex-1 min-w-0 bg-transparent text-[11.5px] font-medium outline-none"
                          style={{ color: "var(--text-primary)" }}
                        />
                      </form>
                    );
                  }

                  return (
                    <div
                      key={vault.path}
                      role="menuitem"
                      title={vault.path}
                      onClick={() => handleSelectVault(vault.path)}
                      className="group flex h-[30px] w-full items-center gap-[8px] rounded-[6px] px-[8px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isActive
                          ? "var(--bg-surface)"
                          : undefined,
                      }}
                    >
                      <Folder
                        className="h-[12px] w-[12px] shrink-0"
                        style={{
                          color: isActive
                            ? "var(--accent-text)"
                            : "var(--text-tertiary)",
                        }}
                      />
                      <span
                        className={`flex-1 truncate text-[11.5px] ${
                          isActive ? "font-medium" : "font-normal"
                        }`}
                        style={{
                          color: isActive
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                        }}
                      >
                        {vault.name}
                      </span>

                      {isActive ? (
                        <Check
                          className="h-[11px] w-[11px] shrink-0"
                          style={{ color: "var(--accent-text)" }}
                        />
                      ) : (
                        <div className="flex h-[20px] shrink-0 items-center gap-[8px] opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-150">
                          <button
                            type="button"
                            aria-label={`重命名笔记库 ${vault.name}`}
                            title="重命名笔记库"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(vault.path);
                            }}
                            className="flex h-[20px] w-[20px] items-center justify-center rounded-[4px] cursor-pointer text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                          >
                            <PencilLine className="h-[12px] w-[12px]" />
                          </button>
                          <button
                            type="button"
                            aria-label={`移除笔记库 ${vault.name}`}
                            title="从列表移除（不删除本地文件）"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeSavedVault(vault.path);
                            }}
                            className="flex h-[20px] w-[20px] items-center justify-center rounded-[4px] cursor-pointer hover:bg-[var(--del-bg)] transition-colors"
                            style={{ color: "var(--del)" }}
                          >
                            <Trash2 className="h-[12px] w-[12px]" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </ScrollArea>

            {/* Menu Divider */}
            <div className="px-[3px] py-[4px]">
              <div
                className="h-[1px] w-full"
                style={{ backgroundColor: "var(--border-subtle)" }}
              />
            </div>

            {/* Action 1: 添加笔记库… */}
            <button
              type="button"
              role="menuitem"
              onClick={handleAddVault}
              className="flex h-[30px] w-full items-center gap-[8px] rounded-[6px] px-[8px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
            >
              <FolderPlus
                className="h-[12px] w-[12px] shrink-0"
                style={{ color: "var(--text-tertiary)" }}
              />
              <span
                className="text-[11.5px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                添加笔记库…
              </span>
            </button>

            {/* Action 2: 重命名笔记库 */}
            <button
              type="button"
              role="menuitem"
              disabled={!activePath}
              onClick={() => startRename(activePath)}
              className="flex h-[30px] w-full items-center gap-[8px] rounded-[6px] px-[8px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PencilLine
                className="h-[12px] w-[12px] shrink-0"
                style={{ color: "var(--text-tertiary)" }}
              />
              <span
                className="text-[11.5px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                重命名笔记库
              </span>
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
