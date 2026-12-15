import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  FileText,
  Folder,
  Library,
  Plus,
  Search,
  Star,
} from "lucide-react";
import type { FileNode } from "../../types/vault";
import { useVaultStore } from "../../store/useVaultStore";
import { ScrollArea } from "../ui/ScrollArea";

type TreeFilter = "all" | "favorites" | "pending";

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

function filterTree(
  nodes: FileNode[],
  query: string,
  filter: TreeFilter,
  favorites: Set<string>,
  pendingPaths: Set<string>
): FileNode[] {
  const q = query.trim().toLowerCase();
  const out: FileNode[] = [];

  for (const n of nodes) {
    if (n.isDir) {
      const children = filterTree(
        n.children ?? [],
        query,
        filter,
        favorites,
        pendingPaths
      );
      if (children.length > 0) {
        out.push({ ...n, children });
      }
    } else {
      const matchFilter =
        filter === "all" ||
        (filter === "favorites" && favorites.has(n.path)) ||
        (filter === "pending" && pendingPaths.has(n.path));
      const matchQuery =
        !q ||
        n.name.toLowerCase().includes(q) ||
        n.path.toLowerCase().includes(q);
      if (matchFilter && matchQuery) {
        out.push(n);
      }
    }
  }
  return out;
}

function TreeItem({
  node,
  depth,
  selectedPath,
  favorites,
  pendingPaths,
  isDirOpen,
  onDirMouseDown,
  onDirMouseEnter,
  onDirKeyToggle,
  onSelect,
}: {
  node: FileNode;
  depth: number;
  selectedPath: string | null;
  favorites: Set<string>;
  pendingPaths: Set<string>;
  isDirOpen: (path: string, depth: number) => boolean;
  onDirMouseDown: (path: string, depth: number, e: React.MouseEvent) => void;
  onDirMouseEnter: (path: string, e: React.MouseEvent) => void;
  onDirKeyToggle: (path: string, depth: number) => void;
  onSelect: (path: string) => void;
}) {
  if (node.isDir) {
    const open = isDirOpen(node.path, depth);
    const fileCount = countFiles(node.children ?? []);
    return (
      <div className="flex flex-col gap-[1px]">
        <button
          type="button"
          onMouseDown={(e) => onDirMouseDown(node.path, depth, e)}
          onMouseEnter={(e) => onDirMouseEnter(node.path, e)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onDirKeyToggle(node.path, depth);
            }
          }}
          className="flex h-[36px] w-full items-center gap-[5px] rounded-[10px] px-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            paddingLeft: `${depth * 12 + 6}px`,
            color: "var(--text-secondary)",
          }}
        >
          <ChevronRight
            className={`h-[9px] w-[9px] shrink-0 transition-transform duration-150 ${
              open ? "rotate-90" : ""
            }`}
            style={{ color: "var(--text-tertiary)" }}
          />
          <Folder
            className="h-[11px] w-[11px] shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <span className="flex-1 truncate text-[13px] font-medium">
            {node.name}
          </span>
          <span
            className="font-mono text-[11px] shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          >
            {fileCount}
          </span>
        </button>

        {open &&
          node.children?.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              favorites={favorites}
              pendingPaths={pendingPaths}
              isDirOpen={isDirOpen}
              onDirMouseDown={onDirMouseDown}
              onDirMouseEnter={onDirMouseEnter}
              onDirKeyToggle={onDirKeyToggle}
              onSelect={onSelect}
            />
          ))}
      </div>
    );
  }

  const isSelected = selectedPath === node.path;
  const isPending = pendingPaths.has(node.path);
  const isFav = favorites.has(node.path);

  return (
    <button
      type="button"
      onClick={() => onSelect(node.path)}
      className="flex h-[36px] w-full items-center gap-[5px] rounded-[10px] border pr-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
      style={{
        paddingLeft: `${depth * 12 + 20}px`,
        backgroundColor: isSelected ? "var(--bg-surface)" : "transparent",
        borderColor: isSelected ? "var(--border-subtle)" : "transparent",
        color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
      }}
    >
      {isSelected && (
        <span
          className="h-[10px] w-[2px] shrink-0 rounded-[1px]"
          style={{ backgroundColor: "var(--accent)" }}
        />
      )}
      <FileText
        className="h-[10px] w-[10px] shrink-0"
        style={{
          color: isSelected ? "var(--accent-text)" : "var(--text-tertiary)",
        }}
      />
      <span
        className={`flex-1 truncate text-[13px] ${
          isSelected ? "font-medium" : "font-normal"
        }`}
      >
        {node.name}
      </span>
      {isPending ? (
        <span
          className="shrink-0 font-mono text-[8.5px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          待审阅
        </span>
      ) : isFav ? (
        <Star
          className="h-[9px] w-[9px] shrink-0 fill-current"
          style={{ color: "var(--warn)" }}
        />
      ) : null}
    </button>
  );
}

export function VaultExplorer({ width = 338 }: { width?: number }) {
  const {
    fileTree,
    selectedNotePath,
    favoriteNotes,
    pendingChanges,
    openNote,
    createNewNote,
  } = useVaultStore();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TreeFilter>("all");
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState("");
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dragToggleRef = useRef<{
    active: boolean;
    targetOpen: boolean;
    visited: Set<string>;
  }>({ active: false, targetOpen: true, visited: new Set() });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const endDrag = () => {
      if (dragToggleRef.current.active) {
        dragToggleRef.current.active = false;
        dragToggleRef.current.visited.clear();
      }
    };
    window.addEventListener("mouseup", endDrag);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("mouseup", endDrag);
      window.removeEventListener("blur", endDrag);
    };
  }, []);

  const isDirOpen = useCallback(
    (path: string, depth: number) => {
      if (path in openMap) return openMap[path];
      return depth < 2;
    },
    [openMap]
  );

  const handleDirMouseDown = useCallback(
    (path: string, depth: number, e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const nextOpen = !isDirOpen(path, depth);
      dragToggleRef.current = {
        active: true,
        targetOpen: nextOpen,
        visited: new Set([path]),
      };
      setOpenMap((prev) => ({ ...prev, [path]: nextOpen }));
    },
    [isDirOpen]
  );

  const handleDirMouseEnter = useCallback(
    (path: string, e: React.MouseEvent) => {
      const drag = dragToggleRef.current;
      if (!drag.active) return;
      if ((e.buttons & 1) === 0) {
        drag.active = false;
        drag.visited.clear();
        return;
      }
      if (drag.visited.has(path)) return;
      drag.visited.add(path);
      setOpenMap((prev) => ({ ...prev, [path]: drag.targetOpen }));
    },
    []
  );

  const handleDirKeyToggle = useCallback(
    (path: string, depth: number) => {
      const nextOpen = !isDirOpen(path, depth);
      setOpenMap((prev) => ({ ...prev, [path]: nextOpen }));
    },
    [isDirOpen]
  );

  const totalCount = useMemo(() => countFiles(fileTree), [fileTree]);
  const favoritesSet = useMemo(() => new Set(favoriteNotes), [favoriteNotes]);
  const pendingSet = useMemo(
    () => new Set(pendingChanges.map((c) => c.path)),
    [pendingChanges]
  );

  const visibleTree = useMemo(
    () => filterTree(fileTree, query, filter, favoritesSet, pendingSet),
    [fileTree, query, filter, favoritesSet, pendingSet]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) return;
    await createNewNote(newPath.trim());
    setNewPath("");
    setCreating(false);
  };

  return (
    <aside
      className="flex shrink-0 flex-col h-full overflow-hidden border-l select-none"
      style={{
        width: `${width}px`,
        backgroundColor: "var(--rail)",
        borderLeftColor: "var(--border-subtle)",
      }}
    >
      {/* Tree Search (p=10 12, 32px search box, exact Crysto 2.0 spec) */}
      <div
        className="border-b px-[12px] py-[10px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="flex h-[32px] items-center gap-[6px] rounded-[6px] border px-[8px]"
          style={{
            backgroundColor: "var(--bg-input)",
            borderColor: "var(--border-default)",
          }}
        >
          <Search
            className="h-[11px] w-[11px] shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索笔记、标签或全文"
            className="flex-1 min-w-0 bg-transparent text-[11px] outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <span
            className="rounded-[3px] px-[4px] py-[1px] font-mono text-[8.5px] shrink-0"
            style={{
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-tertiary)",
            }}
          >
            ⌘K
          </span>
        </div>
      </div>

      {/* Tree Filters (全部 / 收藏 / 待审阅, p=12 16) */}
      <div className="flex items-center gap-[3px] px-[16px] py-[12px]">
        {(
          [
            { id: "all", label: "全部" },
            { id: "favorites", label: "收藏" },
            { id: "pending", label: "待审阅" },
          ] as Array<{ id: TreeFilter; label: string }>
        ).map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`rounded-full border px-[7px] py-[2px] text-[11px] cursor-pointer transition-colors ${
                active ? "font-medium" : "font-normal"
              }`}
              style={{
                backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                borderColor: active ? "var(--border-default)" : "transparent",
                color: active ? "var(--text-primary)" : "var(--text-tertiary)",
              }}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Tree List (p=0 12, gap=4) */}
      <ScrollArea
        className="flex-1"
        viewportClassName="px-[12px] pb-2 flex flex-col gap-[4px]"
      >
        {visibleTree.length === 0 ? (
          <div
            className="px-2 py-6 text-center text-[11px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            {query || filter !== "all" ? "没有匹配的笔记" : "暂无 .md 笔记文件"}
          </div>
        ) : (
          visibleTree.map((node) => (
            <TreeItem
              key={node.path}
              node={node}
              depth={0}
              selectedPath={selectedNotePath}
              favorites={favoritesSet}
              pendingPaths={pendingSet}
              isDirOpen={isDirOpen}
              onDirMouseDown={handleDirMouseDown}
              onDirMouseEnter={handleDirMouseEnter}
              onDirKeyToggle={handleDirKeyToggle}
              onSelect={(p) => openNote(p)}
            />
          ))
        )}
      </ScrollArea>

      {/* Quick inline new-note input */}
      {creating && (
        <form
          onSubmit={handleCreate}
          className="flex items-center gap-1 border-t px-[10px] py-[6px]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <input
            type="text"
            autoFocus
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="例如：技术/新笔记.md"
            className="flex-1 min-w-0 rounded-[4px] border px-2 py-1 font-mono text-[10px] outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
            }}
          />
          <button
            type="submit"
            className="rounded-[4px] px-2 py-1 text-[10px] font-medium text-white cursor-pointer"
            style={{ backgroundColor: "var(--accent)" }}
          >
            创建
          </button>
        </form>
      )}

      {/* Tree Footer (32px bg-panel status bar aligned with left 笔记预览状态栏, exact Crysto 2.0 ijNt7) */}
      <div
        className="flex h-[32px] shrink-0 items-center justify-between gap-[6px] border-t px-[18px]"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex items-center gap-[4px] min-w-0 font-mono text-[11px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          <Library className="h-[10px] w-[10px] shrink-0" aria-hidden="true" />
          <span className="truncate">{totalCount} 篇 · 已索引</span>
        </div>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="flex shrink-0 items-center gap-[3px] text-[11px] font-medium cursor-pointer hover:opacity-85"
          style={{ color: "var(--accent-text)" }}
        >
          <Plus className="h-[9px] w-[9px]" />
          <span>新建</span>
        </button>
      </div>
    </aside>
  );
}
