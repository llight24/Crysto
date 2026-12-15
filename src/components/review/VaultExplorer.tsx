import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FileText,
  Folder,
  FolderOpen,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { FileNode } from "../../types/vault";
import { ScrollArea } from "../ui/ScrollArea";

type VaultFilter = "all" | "fav" | "pending";

interface DraggingNoteState {
  path: string;
  name: string;
  sourceDir: string;
  x: number;
  y: number;
}

function getParentDir(relPath: string): string {
  const idx = relPath.lastIndexOf("/");
  return idx >= 0 ? relPath.slice(0, idx) : "";
}

function countFiles(nodes: FileNode[]): number {
  let c = 0;
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) c += countFiles(n.children);
    } else {
      c += 1;
    }
  }
  return c;
}

function flattenFiles(nodes: FileNode[]): FileNode[] {
  const out: FileNode[] = [];
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) out.push(...flattenFiles(n.children));
    } else {
      out.push(n);
    }
  }
  return out;
}

export function VaultExplorer() {
  const {
    fileTree,
    pendingChanges,
    selectedNotePath,
    favoriteNotes,
    openNote,
    createNewNote,
    moveNote,
    setActiveChangeId,
    setActiveRightMode,
  } = useVaultStore();
  const vaultPath = useSettingsStore((s) => s.settings.vaultPath);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VaultFilter>("all");
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>(
    {}
  );
  const [swipingCollapse, setSwipingCollapse] = useState(false);
  const [draggingNote, setDraggingNote] = useState<DraggingNoteState | null>(
    null
  );
  const [dropTargetDir, setDropTargetDir] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  const collapsedDirsRef = useRef(collapsedDirs);
  collapsedDirsRef.current = collapsedDirs;

  // Refs for swipe-to-toggle folder icon gesture
  const swipeCollapseRef = useRef<{
    targetCollapsed: boolean;
    visited: Set<string>;
  } | null>(null);
  const suppressFolderClickRef = useRef(false);

  // Refs for pointer-based note drag-and-drop across directories
  const pendingDragRef = useRef<{
    path: string;
    name: string;
    sourceDir: string;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const dropTargetDirRef = useRef<string | null>(null);
  const suppressFileClickRef = useRef(false);
  const autoExpandTimerRef = useRef<number | null>(null);
  const autoExpandDirRef = useRef<string | null>(null);

  useEffect(() => {
    const clearAutoExpand = () => {
      if (autoExpandTimerRef.current !== null) {
        window.clearTimeout(autoExpandTimerRef.current);
        autoExpandTimerRef.current = null;
      }
      autoExpandDirRef.current = null;
    };

    const onPointerMove = (e: PointerEvent) => {
      // 1. Swipe-collapse across folders while holding folder icon
      if (swipeCollapseRef.current) {
        const hitElements = document.elementsFromPoint(e.clientX, e.clientY);
        for (const el of hitElements) {
          const folderEl = (el as HTMLElement).closest?.(
            "[data-folder-path]"
          ) as HTMLElement | null;
          const folderPath = folderEl?.dataset.folderPath;
          if (folderPath) {
            if (!swipeCollapseRef.current.visited.has(folderPath)) {
              swipeCollapseRef.current.visited.add(folderPath);
              const target = swipeCollapseRef.current.targetCollapsed;
              setCollapsedDirs((prev) =>
                prev[folderPath] === target
                  ? prev
                  : { ...prev, [folderPath]: target }
              );
            }
            break;
          }
        }
        return;
      }

      // 2. Dragging a note across folders / notes
      const drag = pendingDragRef.current;
      if (!drag) return;

      if (!drag.active) {
        const dist = Math.hypot(
          e.clientX - drag.startX,
          e.clientY - drag.startY
        );
        if (dist < 6) return;
        drag.active = true;
        suppressFileClickRef.current = true;
        setMoveError(null);
      }

      setDraggingNote({
        path: drag.path,
        name: drag.name,
        sourceDir: drag.sourceDir,
        x: e.clientX,
        y: e.clientY,
      });

      const hitElements = document.elementsFromPoint(e.clientX, e.clientY);
      let resolvedDir: string | null = null;
      let hoveredCollapsedFolder: string | null = null;

      for (const el of hitElements) {
        const htmlEl = el as HTMLElement;
        if (!hoveredCollapsedFolder) {
          const fPath = htmlEl.dataset?.folderPath;
          if (fPath && collapsedDirsRef.current[fPath]) {
            hoveredCollapsedFolder = fPath;
          }
        }
        if (htmlEl.dataset && "dropDir" in htmlEl.dataset) {
          resolvedDir = htmlEl.dataset.dropDir ?? "";
          break;
        }
      }

      // Auto-expand collapsed folder after hovering 500ms while dragging a note
      if (hoveredCollapsedFolder) {
        if (autoExpandDirRef.current !== hoveredCollapsedFolder) {
          clearAutoExpand();
          autoExpandDirRef.current = hoveredCollapsedFolder;
          const dirToOpen = hoveredCollapsedFolder;
          autoExpandTimerRef.current = window.setTimeout(() => {
            setCollapsedDirs((prev) => ({ ...prev, [dirToOpen]: false }));
            autoExpandTimerRef.current = null;
          }, 500);
        }
      } else {
        clearAutoExpand();
      }

      const nextTarget =
        resolvedDir !== null && resolvedDir !== drag.sourceDir
          ? resolvedDir
          : null;
      if (dropTargetDirRef.current !== nextTarget) {
        dropTargetDirRef.current = nextTarget;
        setDropTargetDir(nextTarget);
      }
    };

    const onPointerUp = () => {
      clearAutoExpand();

      if (swipeCollapseRef.current) {
        swipeCollapseRef.current = null;
        setSwipingCollapse(false);
        window.setTimeout(() => {
          suppressFolderClickRef.current = false;
        }, 0);
      }

      const drag = pendingDragRef.current;
      if (drag) {
        pendingDragRef.current = null;
        const targetDir = dropTargetDirRef.current;
        dropTargetDirRef.current = null;
        setDraggingNote(null);
        setDropTargetDir(null);

        if (drag.active) {
          window.setTimeout(() => {
            suppressFileClickRef.current = false;
          }, 0);

          if (targetDir !== null && targetDir !== drag.sourceDir) {
            void moveNote(drag.path, targetDir).catch((err) => {
              setMoveError(
                err instanceof Error ? err.message : String(err || "移动失败")
              );
            });
          }
        }
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      clearAutoExpand();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [moveNote]);

  const pendingPathSet = useMemo(
    () => new Set(pendingChanges.map((c) => c.path)),
    [pendingChanges]
  );

  const totalCount = useMemo(() => countFiles(fileTree), [fileTree]);

  const flatFiltered = useMemo(() => {
    const all = flattenFiles(fileTree);
    const q = query.trim().toLowerCase();
    return all.filter((f) => {
      if (filter === "fav" && !favoriteNotes.includes(f.path)) return false;
      if (filter === "pending" && !pendingPathSet.has(f.path)) return false;
      if (q && !f.path.toLowerCase().includes(q) && !f.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [fileTree, query, filter, favoriteNotes, pendingPathSet]);

  const handleSelectFile = (path: string) => {
    const pending = pendingChanges.find((c) => c.path === path);
    if (filter === "pending" && pending) {
      setActiveChangeId(pending.id);
      setActiveRightMode("review");
      return;
    }
    void openNote(path);
  };

  const handleCreateNote = async () => {
    const name = window.prompt("输入新笔记路径（例如：技术/新笔记.md）");
    if (!name?.trim()) return;
    await createNewNote(name.trim());
  };

  const renderFileRow = (node: FileNode, isFlat = false) => {
    const active = selectedNotePath === node.path;
    const isPending = pendingPathSet.has(node.path);
    const isFav = favoriteNotes.includes(node.path);
    const parentDir = getParentDir(node.path);
    const isBeingDragged = draggingNote?.path === node.path;

    return (
      <button
        key={node.path}
        type="button"
        title={node.path}
        data-drop-dir={isFlat ? undefined : parentDir}
        onPointerDown={(e) => {
          if (isFlat || e.button !== 0) return;
          pendingDragRef.current = {
            path: node.path,
            name: node.name,
            sourceDir: parentDir,
            startX: e.clientX,
            startY: e.clientY,
            active: false,
          };
        }}
        onClick={() => {
          if (suppressFileClickRef.current) return;
          handleSelectFile(node.path);
        }}
        className={`w-full min-w-0 text-left flex items-center justify-between gap-[8px] border ${
          isFlat ? "px-[12px]" : "px-[8px]"
        } cursor-pointer transition-colors hover:bg-[var(--bg-hover)] ${
          isBeingDragged ? "opacity-45" : ""
        }`}
        style={{
          paddingTop: "var(--row-py)",
          paddingBottom: "var(--row-py)",
          borderRadius: active ? "14px" : "10px",
          backgroundColor: active ? "var(--mod-bg)" : "transparent",
          borderColor: active ? "var(--accent)" : "transparent",
          boxShadow: active ? "var(--island-shadow)" : undefined,
          color: active ? "var(--text-primary)" : "var(--text-secondary)",
        }}
      >
        <span className="inline-flex items-center gap-[8px] min-w-0">
          <FileText
            className="h-[15px] w-[15px] shrink-0"
            style={{
              color: active ? "var(--accent)" : "var(--text-tertiary)",
            }}
            aria-hidden="true"
          />
          <span className="truncate font-mono text-[12px] leading-[19px]">
            {node.name}
          </span>
        </span>

        <span className="flex items-center gap-[4px] shrink-0">
          {isFav && (
            <Star
              className="h-[12px] w-[12px] fill-current"
              style={{ color: "var(--mark-warn)" }}
              aria-hidden="true"
            />
          )}
          {isPending && (
            <span
              className="rounded-full px-[8px] py-[1px] text-[11px] leading-[16px]"
              style={{
                backgroundColor: "var(--warn-bg)",
                color: "var(--warn-text)",
              }}
            >
              待审阅
            </span>
          )}
        </span>
      </button>
    );
  };

  const renderTree = (nodes: FileNode[], depth = 0) => {
    const dirs = nodes.filter((n) => n.isDir);
    const files = nodes.filter((n) => !n.isDir);
    const childIndentClass =
      depth < 5 ? "ml-[15px] pl-[6px]" : "ml-[8px] pl-[4px]";

    return (
      <div
        className="flex flex-col min-w-0"
        style={{
          gap: depth === 0 ? "var(--tree-group-gap)" : "var(--tree-item-gap)",
        }}
      >
        {dirs.map((dir) => {
          const isCollapsed = !!collapsedDirs[dir.path];
          const dirCount = countFiles(dir.children ?? []);
          const isDropTarget =
            draggingNote !== null && dropTargetDir === dir.path;
          return (
            <div
              key={dir.path}
              data-drop-dir={dir.path}
              className="flex flex-col min-w-0 rounded-[12px] transition-colors"
              style={{
                gap: "var(--tree-item-gap)",
                backgroundColor: isDropTarget ? "var(--mod-bg)" : undefined,
                boxShadow: isDropTarget
                  ? "inset 0 0 0 1px var(--accent)"
                  : undefined,
              }}
            >
              <button
                type="button"
                title={dir.path}
                data-folder-path={dir.path}
                data-drop-dir={dir.path}
                onClick={() => {
                  if (suppressFolderClickRef.current) return;
                  setCollapsedDirs((prev) => ({
                    ...prev,
                    [dir.path]: !prev[dir.path],
                  }));
                }}
                className="w-full min-w-0 flex items-center justify-between gap-[8px] px-[8px] rounded-[10px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  paddingTop: "var(--dir-py)",
                  paddingBottom: "var(--dir-py)",
                }}
              >
                <span className="inline-flex items-center gap-[8px] min-w-0">
                  <span
                    title="按住拖动可快速折叠/展开多个目录"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      e.preventDefault();
                      const nextCollapsed = !collapsedDirsRef.current[dir.path];
                      suppressFolderClickRef.current = true;
                      swipeCollapseRef.current = {
                        targetCollapsed: nextCollapsed,
                        visited: new Set([dir.path]),
                      };
                      setSwipingCollapse(true);
                      setCollapsedDirs((prev) => ({
                        ...prev,
                        [dir.path]: nextCollapsed,
                      }));
                    }}
                    className="inline-flex h-[20px] w-[20px] -ml-[2px] shrink-0 items-center justify-center rounded-[6px] cursor-ns-resize transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    {isCollapsed ? (
                      <Folder
                        className="h-[15px] w-[15px] shrink-0"
                        style={{ color: "var(--text-secondary)" }}
                        aria-hidden="true"
                      />
                    ) : (
                      <FolderOpen
                        className="h-[15px] w-[15px] shrink-0"
                        style={{ color: "var(--accent)" }}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span
                    className="truncate text-[13px] leading-[18px] font-medium"
                    style={{
                      color: isCollapsed
                        ? "var(--text-secondary)"
                        : "var(--text-primary)",
                    }}
                  >
                    {dir.name}
                  </span>
                </span>
                <span
                  className="font-mono text-[11px] leading-[16px] font-medium tabular-nums shrink-0"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {dirCount}
                </span>
              </button>

              {!isCollapsed && dir.children && dir.children.length > 0 && (
                <div
                  data-drop-dir={dir.path}
                  className={`${childIndentClass} border-l flex flex-col min-w-0`}
                  style={{
                    borderColor: "var(--border-subtle)",
                    gap: "var(--tree-item-gap)",
                  }}
                >
                  {renderTree(dir.children, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {files.length > 0 && (
          <div
            className="flex flex-col min-w-0"
            style={{ gap: "var(--tree-item-gap)" }}
          >
            {files.map((f) => renderFileRow(f, false))}
          </div>
        )}
      </div>
    );
  };

  const useFlatList = query.trim().length > 0 || filter !== "all";

  return (
    <aside
      className="crysto-island flex h-full w-full flex-col justify-between overflow-hidden select-none min-w-0"
      style={{ padding: "var(--panel-pad)", gap: "var(--panel-gap)" }}
    >
      <div
        className="flex flex-1 min-h-0 flex-col"
        style={{ gap: "var(--panel-gap)" }}
      >
        {/* Vault Search Input (exact Stitch 02_vault_reader) */}
        <div className="relative flex items-center gap-[8px]">
          <div className="relative flex flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-[14px] h-[15px] w-[15px]"
              style={{ color: "var(--text-tertiary)" }}
              aria-hidden="true"
            />
            <input
              type="search"
              data-vault-search="true"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索笔记、标签或全文"
              placeholder="搜索笔记、标签或全文…"
              className="w-full rounded-[16px] border py-[9px] pl-[36px] pr-[30px] text-[13px] leading-[18px] outline-none transition-colors focus:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
                boxShadow: "var(--shadow-island)",
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="清除搜索"
                className="absolute right-[10px] rounded-full p-0.5 cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-tertiary)" }}
              >
                <X className="h-[13px] w-[13px]" />
              </button>
            )}
          </div>
          {vaultPath && (
            <button
              type="button"
              onClick={handleCreateNote}
              title="新建笔记"
              aria-label="新建笔记"
              className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[14px] border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
                color: "var(--text-secondary)",
              }}
            >
              <Plus className="h-[16px] w-[16px]" />
            </button>
          )}
        </div>

        {/* Filter Pills: 全部 / 收藏 / 待审阅 */}
        <div
          role="tablist"
          aria-label="笔记筛选"
          className="grid grid-cols-3 gap-[6px] rounded-full border p-[5px]"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {(
            [
              { id: "all", label: "全部" },
              { id: "fav", label: "收藏" },
              { id: "pending", label: "待审阅" },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(item.id)}
                className="rounded-full border px-[10px] py-[5px] text-[11px] leading-[16px] font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-surface)" : "transparent",
                  borderColor: active ? "var(--border-default)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: active ? "var(--shadow-island)" : undefined,
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Move error notice */}
        {moveError && (
          <div
            className="flex items-center justify-between gap-[8px] rounded-[10px] border px-[10px] py-[6px] text-[11.5px]"
            style={{
              backgroundColor: "var(--del-bg)",
              borderColor: "var(--del-line)",
              color: "var(--del-text)",
            }}
          >
            <span className="min-w-0 truncate" title={moveError}>
              {moveError}
            </span>
            <button
              type="button"
              onClick={() => setMoveError(null)}
              aria-label="关闭提示"
              className="shrink-0 rounded-full p-0.5 cursor-pointer hover:opacity-80"
            >
              <X className="h-[12px] w-[12px]" />
            </button>
          </div>
        )}

        {/* Folder Tree / Filtered List */}
        <ScrollArea
          className={`flex-1 min-h-0 ${swipingCollapse ? "cursor-ns-resize" : ""}`}
          viewportClassName="flex flex-col gap-[8px] overflow-x-hidden"
        >
          {!vaultPath ? (
            <div
              className="px-[10px] py-[20px] text-[12px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              请先在顶部或设置中选择本地笔记库目录
            </div>
          ) : useFlatList ? (
            flatFiltered.length === 0 ? (
              <div
                className="px-[10px] py-[20px] text-[12px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                没有匹配的笔记
              </div>
            ) : (
              <div className="flex flex-col gap-[4px] min-w-0">
                {flatFiltered.map((f) => renderFileRow(f, true))}
              </div>
            )
          ) : (
            <div
              data-drop-dir=""
              className="flex flex-1 flex-col gap-[8px] min-w-0"
            >
              {renderTree(fileTree)}

              {draggingNote && draggingNote.sourceDir !== "" && (
                <div
                  data-drop-dir=""
                  className="mt-[4px] flex items-center justify-center rounded-[12px] border border-dashed px-[12px] py-[10px] text-[11.5px] font-medium transition-colors"
                  style={{
                    backgroundColor:
                      dropTargetDir === "" ? "var(--mod-bg)" : "var(--bg-panel)",
                    borderColor:
                      dropTargetDir === ""
                        ? "var(--accent)"
                        : "var(--border-strong)",
                    color:
                      dropTargetDir === ""
                        ? "var(--accent-text)"
                        : "var(--text-secondary)",
                  }}
                >
                  松开以移至根目录
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Local Vault Summary Footer */}
      <div
        className="flex shrink-0 items-center justify-between border-t pt-[14px] px-[4px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <span
          className="text-[11px] leading-[16px]"
          style={{ color: "var(--text-secondary)" }}
        >
          本地索引正常
        </span>
        <span
          className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
          style={{ color: "var(--text-tertiary)" }}
        >
          {totalCount.toLocaleString()} 篇
        </span>
      </div>

      {/* Floating Drag Ghost Pill */}
      {draggingNote &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[9999] inline-flex max-w-[220px] items-center gap-[6px] rounded-full border px-[12px] py-[6px] font-mono text-[12px] font-medium"
            style={{
              left: `${draggingNote.x + 12}px`,
              top: `${draggingNote.y + 12}px`,
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--text-primary)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <FileText
              className="h-[13px] w-[13px] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span className="truncate">{draggingNote.name}</span>
          </div>,
          document.body
        )}
    </aside>
  );
}
