import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, FileText, Search, X } from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import type { FileNode, SearchHit } from "../../types/vault";
import { ScrollArea } from "../ui/ScrollArea";

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface FlatResult {
  path: string;
  name: string;
  snippet?: string;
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

export function GlobalSearchDialog({
  open,
  onOpenChange,
}: GlobalSearchDialogProps) {
  const { fileTree, openNote } = useVaultStore();
  const vaultPath = useSettingsStore((s) => s.settings.vaultPath);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [contentHits, setContentHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const allFiles = useMemo(() => flattenFiles(fileTree), [fileTree]);

  // Open / close native top-layer <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      setQuery("");
      setContentHits([]);
      setActiveIdx(0);
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback when native closedby="any" is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  // Debounced full-text vault search
  useEffect(() => {
    const q = query.trim();
    if (!open || !vaultPath || q.length === 0) {
      setContentHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      tauriApi
        .searchNotes(vaultPath, q)
        .then((hits) => {
          if (!cancelled) setContentHits(hits);
        })
        .catch(() => {
          if (!cancelled) setContentHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, vaultPath, query]);

  const results: FlatResult[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allFiles.slice(0, 12).map((f) => ({
        path: f.path,
        name: f.name,
      }));
    }

    const merged = new Map<string, FlatResult>();
    for (const f of allFiles) {
      if (
        f.name.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q)
      ) {
        merged.set(f.path, { path: f.path, name: f.name });
      }
    }
    for (const hit of contentHits) {
      const existing = merged.get(hit.path);
      const name = hit.path.split("/").pop() || hit.path;
      merged.set(hit.path, {
        path: hit.path,
        name: existing?.name || name,
        snippet: hit.snippet || existing?.snippet,
      });
    }
    return Array.from(merged.values()).slice(0, 30);
  }, [allFiles, contentHits, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, results.length]);

  const handleSelect = (path: string) => {
    onOpenChange(false);
    void openNote(path);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = results[activeIdx];
      if (target) handleSelect(target.path);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="全局搜索笔记或标签"
      onClose={() => onOpenChange(false)}
      className="crysto-search-dialog"
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
        {/* Search Input Row */}
        <div
          className="flex shrink-0 items-center gap-[12px] border-b px-[20px] py-[14px]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Search
            className="h-[17px] w-[17px] shrink-0"
            style={{ color: "var(--accent)" }}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索笔记标题、路径、标签或全文…"
            className="flex-1 bg-transparent text-[14px] leading-[22px] outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="清除搜索内容"
              className="flex h-[24px] w-[24px] items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-tertiary)" }}
            >
              <X className="h-[14px] w-[14px]" />
            </button>
          )}
          <kbd
            className="rounded-[8px] border px-[8px] py-[2px] font-mono text-[11px] leading-[16px]"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-tertiary)",
            }}
          >
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <ScrollArea
          className="flex-1 min-h-0"
          viewportClassName="p-[10px] flex flex-col gap-[4px]"
        >
          {!vaultPath ? (
            <div
              className="px-[12px] py-[28px] text-center text-[13px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              请先选择本地笔记库后再搜索
            </div>
          ) : results.length === 0 ? (
            <div
              className="px-[12px] py-[28px] text-center text-[13px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              {searching ? "正在检索笔记库…" : "未找到匹配的笔记或内容"}
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={item.path}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => handleSelect(item.path)}
                  className="flex w-full items-center justify-between gap-[12px] rounded-[12px] border px-[14px] py-[10px] text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--mod-bg)" : "transparent",
                    borderColor: active ? "var(--accent)" : "transparent",
                  }}
                >
                  <div className="flex min-w-0 items-start gap-[10px]">
                    <FileText
                      className="mt-[2px] h-[15px] w-[15px] shrink-0"
                      style={{
                        color: active ? "var(--accent)" : "var(--text-tertiary)",
                      }}
                      aria-hidden="true"
                    />
                    <div className="flex min-w-0 flex-col gap-[2px]">
                      <span
                        className="truncate font-mono text-[12px] leading-[19px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {item.path}
                      </span>
                      {item.snippet && (
                        <span
                          className="line-clamp-1 text-[11px] leading-[16px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {item.snippet}
                        </span>
                      )}
                    </div>
                  </div>
                  {active && (
                    <CornerDownLeft
                      className="h-[14px] w-[14px] shrink-0"
                      style={{ color: "var(--accent-text)" }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })
          )}
        </ScrollArea>

        {/* Footer Hint */}
        <div
          className="flex shrink-0 items-center justify-between border-t px-[18px] py-[10px] text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-tertiary)",
          }}
        >
          <span>
            {query.trim()
              ? `找到 ${results.length} 条匹配${searching ? "（检索中…）" : ""}`
              : `共 ${allFiles.length.toLocaleString()} 篇笔记`}
          </span>
          <span className="font-mono">↑↓ 选择 · ⏎ 打开</span>
        </div>
      </div>
    </dialog>
  );
}
