import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Columns2,
  Eye,
  FileDiff,
  FileText,
  GitBranch,
  Library,
  Link2,
  PanelRightClose,
  Rows2,
  Save,
  Settings,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import type { FileNode } from "../../types/vault";
import { MonacoDiffView } from "./MonacoDiffView";
import { MonacoEditorView } from "./MonacoEditorView";
import { MarkdownPreview } from "./MarkdownPreview";
import { VaultExplorer } from "./VaultExplorer";
import { GitHistoryView } from "./GitHistoryView";
import { ResizeHandle } from "../ui/ResizeHandle";

const VAULT_TREE_MIN = 200;
const VAULT_TREE_MAX = 380;
const MIN_NOTE_PREVIEW_PX = 320;
const VAULT_TREE_STORAGE_KEY = "crysto:width-vault-tree";

function countLineDelta(original: string, modified: string) {
  const origLines = original ? original.split("\n") : [];
  const modLines = modified ? modified.split("\n") : [];
  const added = Math.max(0, modLines.length - origLines.length);
  const removed = Math.max(0, origLines.length - modLines.length);
  return { added, removed };
}

function countTreeFiles(nodes: FileNode[]): number {
  let c = 0;
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) c += countTreeFiles(n.children);
    } else {
      c += 1;
    }
  }
  return c;
}

function parseNoteMetadata(relPath: string, content: string) {
  const lines = content.split("\n");
  const stem =
    relPath
      .split("/")
      .pop()
      ?.replace(/\.(md|markdown)$/i, "") || relPath;
  let title = stem;
  const tags: string[] = [];

  let i = 0;
  if (lines[0]?.trim() === "---") {
    i = 1;
    while (i < lines.length && lines[i].trim() !== "---") {
      const l = lines[i].trim();
      if (l.startsWith("title:")) {
        const t = l.slice(6).trim().replace(/^["']|["']$/g, "");
        if (t) title = t;
      } else if (l.startsWith("tags:")) {
        const raw = l
          .slice(5)
          .trim()
          .replace(/^\[|\]$/g, "");
        for (const item of raw.split(",")) {
          const clean = item.trim().replace(/^["']|["']$/g, "");
          if (clean) tags.push(clean);
        }
      }
      i += 1;
    }
    i += 1;
  }

  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith("# ")) {
      title = l.slice(2).trim();
      break;
    }
  }

  const byteSize = new TextEncoder().encode(content).length;
  const sizeLabel =
    byteSize >= 1024
      ? `${(byteSize / 1024).toFixed(1)} KB`
      : `${byteSize} B`;

  return { title, tags, lineCount: lines.length, sizeLabel };
}

export function ReviewPane() {
  const {
    fileTree,
    pendingChanges,
    activeChangeId,
    activeRightMode,
    selectedNotePath,
    selectedNoteContent,
    selectedNoteDirty,
    favoriteNotes,
    gitStatus,
    setActiveChangeId,
    setActiveRightMode,
    setRightPanelCollapsed,
    toggleFavoriteNote,
    updateProposedContent,
    acceptChange,
    rejectChange,
    openNote,
    setSelectedNoteContent,
    saveSelectedNote,
  } = useVaultStore();
  const { settings, setSettingsDialogOpen } = useSettingsStore();
  const { vaultPath, autoGitCommit } = settings;

  const [sideBySide, setSideBySide] = useState(true);
  const [reviewViewType, setReviewViewType] = useState<"diff" | "preview">("diff");
  const [vaultViewType, setVaultViewType] = useState<"preview" | "edit">("preview");
  const [processing, setProcessing] = useState(false);
  const [backlinks, setBacklinks] = useState<string[]>([]);
  const vaultBodyRef = useRef<HTMLDivElement>(null);
  const [vaultTreeWidth, setVaultTreeWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(VAULT_TREE_STORAGE_KEY));
      if (saved >= VAULT_TREE_MIN && saved <= VAULT_TREE_MAX) return saved;
    } catch {
      // ignore
    }
    return 262;
  });

  const clampVaultTree = useCallback((desired: number, totalWidth: number) => {
    const dynamicMax =
      totalWidth > 0
        ? Math.max(
            VAULT_TREE_MIN,
            Math.min(VAULT_TREE_MAX, totalWidth - MIN_NOTE_PREVIEW_PX)
          )
        : VAULT_TREE_MAX;
    return Math.min(dynamicMax, Math.max(VAULT_TREE_MIN, desired));
  }, []);

  useEffect(() => {
    const el = vaultBodyRef.current;
    if (!el || activeRightMode !== "vault") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        setVaultTreeWidth((prev) => clampVaultTree(prev, w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeRightMode, clampVaultTree]);

  const diffNavRef = useRef<{ next: () => void; prev: () => void } | null>(null);

  const totalNotes = useMemo(() => countTreeFiles(fileTree), [fileTree]);

  const activeChange = useMemo(
    () =>
      pendingChanges.find((c) => c.id === activeChangeId) ??
      pendingChanges[0] ??
      null,
    [pendingChanges, activeChangeId]
  );

  const noteMeta = useMemo(
    () =>
      selectedNotePath
        ? parseNoteMetadata(selectedNotePath, selectedNoteContent)
        : null,
    [selectedNotePath, selectedNoteContent]
  );

  // Compute real backlinks for the opened Vault note
  useEffect(() => {
    if (activeRightMode !== "vault" || !vaultPath || !selectedNotePath) {
      setBacklinks([]);
      return;
    }
    const stem =
      selectedNotePath
        .split("/")
        .pop()
        ?.replace(/\.(md|markdown)$/i, "") || "";
    if (!stem) return;
    let cancelled = false;
    tauriApi
      .searchNotes(vaultPath, stem)
      .then((hits) => {
        if (cancelled) return;
        const unique = Array.from(
          new Set(hits.map((h) => h.path).filter((p) => p !== selectedNotePath))
        );
        setBacklinks(unique.slice(0, 8));
      })
      .catch(() => {
        if (!cancelled) setBacklinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeRightMode, vaultPath, selectedNotePath]);

  const runAction = async (fn: () => Promise<void>) => {
    setProcessing(true);
    try {
      await fn();
    } finally {
      setProcessing(false);
    }
  };

  const isFav = selectedNotePath
    ? favoriteNotes.includes(selectedNotePath)
    : false;

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-app)" }}
    >
      {/* Mode Bar (42px, bg-panel, exact 1:1 Crysto.pen spec) */}
      <div
        className="flex h-[42px] shrink-0 items-center justify-between border-b px-[10px] select-none"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex items-center gap-[2px] rounded-[7px] border p-[2px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {(
            [
              {
                id: "review",
                label: "变更审阅",
                badge: pendingChanges.length > 0 ? pendingChanges.length : null,
              },
              { id: "vault", label: "笔记库", badge: null },
              { id: "history", label: "Git 历史回档", badge: null },
            ] as const
          ).map((tab) => {
            const active = activeRightMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveRightMode(tab.id)}
                className={`flex h-[24px] items-center gap-[5px] rounded-[5px] border px-[8px] text-[11.5px] cursor-pointer transition-colors ${
                  active ? "font-semibold" : "font-normal"
                }`}
                style={{
                  backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                  borderColor: active ? "var(--border-default)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-tertiary)",
                }}
              >
                {active && (
                  <span
                    className="h-[11px] w-[2px] rounded-full shrink-0"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <span>{tab.label}</span>
                {tab.badge !== null && (
                  <span
                    className="rounded-full px-[5px] font-mono text-[9.5px] font-normal"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)",
                      color: active
                        ? "var(--accent-text)"
                        : "var(--text-tertiary)",
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Panel Controls (exact Crysto.pen: 1x14 divider + 22x22 collapse + 26x26 settings) */}
        <div className="flex items-center gap-[4px]">
          {activeRightMode === "vault" && (
            <div
              className="mr-[2px] flex items-center gap-[5px] text-[9.5px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              <Library className="h-[10px] w-[10px]" />
              <span>{totalNotes} 篇笔记 · 已索引</span>
            </div>
          )}

          <span
            className="h-[14px] w-[1px]"
            style={{ backgroundColor: "var(--border-default)" }}
          />
          <button
            type="button"
            onClick={() => setRightPanelCollapsed(true)}
            aria-label="收起右侧面板"
            title="收起右侧面板"
            className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:opacity-80"
            style={{ color: "var(--text-tertiary)" }}
          >
            <PanelRightClose className="h-[13px] w-[13px]" />
          </button>
          <button
            type="button"
            onClick={() => setSettingsDialogOpen(true)}
            aria-label="打开设置"
            title="设置"
            className="flex h-[26px] w-[26px] items-center justify-center rounded-[6px] border cursor-pointer transition-colors hover:opacity-90"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <Settings className="h-[14px] w-[14px]" />
          </button>
        </div>
      </div>

      {/* Mode 1: Diff Review */}
      {activeRightMode === "review" && (
        <div
          key="mode-review"
          className="crysto-view-enter flex flex-1 flex-col min-h-0 overflow-hidden"
        >
          {pendingChanges.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-tertiary)",
                }}
              >
                <FileDiff className="h-5 w-5" />
              </div>
              <div className="text-[13px] font-semibold">
                当前没有待审阅的笔记变更
              </div>
              <p
                className="max-w-sm text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                在左侧输入文本、网页链接或截图并发送后，AI
                整理的 Markdown 变更会进入此处供你逐行 Diff 审阅、直接编辑微调，确认后写入本地文件并自动生成 Git 快照。
              </p>
              <button
                type="button"
                onClick={() => setActiveRightMode("vault")}
                className="rounded-[6px] border px-3 py-1.5 text-xs cursor-pointer"
                style={{
                  borderColor: "var(--border-default)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                浏览本地笔记库
              </button>
            </div>
          ) : (
            <>
              {/* File Tabs (34px, bg-panel) */}
              <div
                className="flex h-[34px] items-stretch overflow-x-auto border-b shrink-0 select-none"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                {pendingChanges.map((ch) => {
                  const isActive = activeChange?.id === ch.id;
                  const delta = countLineDelta(
                    ch.originalContent,
                    ch.proposedContent
                  );
                  const badgeBg =
                    ch.action === "create"
                      ? "var(--add-bg)"
                      : ch.action === "delete"
                        ? "var(--del-bg)"
                        : "var(--mod-bg)";
                  const badgeFg =
                    ch.action === "create"
                      ? "var(--add)"
                      : ch.action === "delete"
                        ? "var(--del)"
                        : "var(--mod)";
                  const badgeLetter =
                    ch.action === "create"
                      ? "A"
                      : ch.action === "delete"
                        ? "D"
                        : "M";

                  return (
                    <div
                      key={ch.id}
                      onClick={() => setActiveChangeId(ch.id)}
                      className="group relative flex items-center gap-1.5 border-r px-2.5 text-[11px] shrink-0 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isActive
                          ? "var(--bg-app)"
                          : "var(--bg-panel)",
                        borderRightColor: "var(--border-subtle)",
                        color: isActive
                          ? "var(--text-primary)"
                          : "var(--text-tertiary)",
                      }}
                    >
                      {isActive && (
                        <span
                          className="absolute inset-x-0 top-0 h-[2px]"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                      )}
                      <span
                        className="flex h-[13px] w-[13px] items-center justify-center rounded-[3px] font-mono text-[9px] font-bold"
                        style={{ backgroundColor: badgeBg, color: badgeFg }}
                      >
                        {badgeLetter}
                      </span>
                      <span className="max-w-[180px] truncate font-mono">
                        {ch.path}
                      </span>
                      {(delta.added > 0 || delta.removed > 0) && (
                        <span className="font-mono text-[10px] opacity-80">
                          {delta.added > 0 && (
                            <span style={{ color: "var(--add)" }}>
                              +{delta.added}
                            </span>
                          )}{" "}
                          {delta.removed > 0 && (
                            <span style={{ color: "var(--del)" }}>
                              -{delta.removed}
                            </span>
                          )}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          runAction(() => rejectChange(ch.id));
                        }}
                        title="拒绝此变更"
                        className="ml-0.5 rounded p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <X className="h-[10px] w-[10px]" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Review Toolbar (52px, bg-panel) */}
              {activeChange && (
                <div
                  className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs shrink-0"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <div className="flex flex-col gap-0.5 min-w-0 max-w-[340px]">
                    <span className="truncate font-mono text-[11.5px] font-medium">
                      {activeChange.path}
                    </span>
                    <span
                      className="truncate text-[10.5px]"
                      style={{ color: "var(--text-tertiary)" }}
                      title={activeChange.reason}
                    >
                      {activeChange.reason || "AI 自动整理归纳"}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {reviewViewType === "diff" && (
                      <>
                        <div
                          className="flex items-center gap-[1px] rounded-[5px] border p-[1px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => diffNavRef.current?.prev()}
                            className="rounded-[4px] p-1 cursor-pointer"
                            style={{ color: "var(--text-secondary)" }}
                            title="上一处差异"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => diffNavRef.current?.next()}
                            className="rounded-[4px] p-1 cursor-pointer"
                            style={{ color: "var(--text-secondary)" }}
                            title="下一处差异"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>

                        <div
                          className="flex items-center gap-[1px] rounded-[5px] border p-[1px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-subtle)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setSideBySide(true)}
                            className="flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10.5px] cursor-pointer"
                            style={{
                              backgroundColor: sideBySide
                                ? "var(--bg-elevated)"
                                : "transparent",
                              color: sideBySide
                                ? "var(--text-primary)"
                                : "var(--text-tertiary)",
                            }}
                          >
                            <Columns2 className="h-3 w-3" />
                            <span>并排</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSideBySide(false)}
                            className="flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10.5px] cursor-pointer"
                            style={{
                              backgroundColor: !sideBySide
                                ? "var(--bg-elevated)"
                                : "transparent",
                              color: !sideBySide
                                ? "var(--text-primary)"
                                : "var(--text-tertiary)",
                            }}
                          >
                            <Rows2 className="h-3 w-3" />
                            <span>行内</span>
                          </button>
                        </div>
                      </>
                    )}

                    <div
                      className="flex items-center gap-[1px] rounded-[5px] border p-[1px]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setReviewViewType("diff")}
                        className="flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10.5px] cursor-pointer"
                        style={{
                          backgroundColor:
                            reviewViewType === "diff"
                              ? "var(--bg-elevated)"
                              : "transparent",
                          color:
                            reviewViewType === "diff"
                              ? "var(--text-primary)"
                              : "var(--text-tertiary)",
                        }}
                      >
                        <Code2 className="h-3 w-3" />
                        <span>Diff</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewViewType("preview")}
                        className="flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10.5px] cursor-pointer"
                        style={{
                          backgroundColor:
                            reviewViewType === "preview"
                              ? "var(--bg-elevated)"
                              : "transparent",
                          color:
                            reviewViewType === "preview"
                              ? "var(--text-primary)"
                              : "var(--text-tertiary)",
                        }}
                      >
                        <Eye className="h-3 w-3" />
                        <span>预览</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        runAction(() => rejectChange(activeChange.id))
                      }
                      className="flex items-center gap-1 rounded-[5px] border px-2 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--del-bg)",
                        borderColor: "var(--del-line)",
                        color: "var(--del)",
                      }}
                    >
                      <X className="h-3 w-3" />
                      <span>拒绝</span>
                    </button>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        runAction(() => acceptChange(activeChange.id))
                      }
                      className="flex items-center gap-1 rounded-[5px] px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      <Check className="h-3 w-3" />
                      <span>接受并写入</span>
                    </button>
                  </div>
                </div>
              )}

              <div
                key={`review-${activeChange?.id ?? "none"}-${reviewViewType}`}
                className="crysto-view-enter flex-1 min-h-0"
              >
                {activeChange &&
                  (reviewViewType === "diff" ? (
                    <MonacoDiffView
                      key={activeChange.id}
                      original={activeChange.originalContent}
                      modified={activeChange.proposedContent}
                      renderSideBySide={sideBySide}
                      editable={activeChange.action !== "delete"}
                      onModifiedChange={(val) =>
                        updateProposedContent(activeChange.id, val)
                      }
                      diffNavigatorRef={diffNavRef}
                    />
                  ) : (
                    <MarkdownPreview
                      content={activeChange.proposedContent}
                      editable={activeChange.action !== "delete"}
                      onChange={(val) =>
                        updateProposedContent(activeChange.id, val)
                      }
                      sourcePath={activeChange.path}
                    />
                  ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Mode 2: Vault (Left = Resizable Library Tree, Right = Note Preview/Editor) */}
      {activeRightMode === "vault" && (
        <div
          key="mode-vault"
          ref={vaultBodyRef}
          className="crysto-view-enter flex flex-1 min-h-0 overflow-hidden"
        >
          {/* Left: Resizable Library Tree */}
          <VaultExplorer width={vaultTreeWidth} />
          <ResizeHandle
            onResize={(dx) => {
              const totalW =
                vaultBodyRef.current?.getBoundingClientRect().width ?? 0;
              setVaultTreeWidth((prev) => clampVaultTree(prev + dx, totalW));
            }}
            onResizeEnd={() => {
              try {
                localStorage.setItem(
                  VAULT_TREE_STORAGE_KEY,
                  String(vaultTreeWidth)
                );
              } catch {
                // ignore
              }
            }}
            ariaLabel="调整笔记库目录树宽度"
          />

          {/* Right: Note Preview / Editor */}
          <div
            className="flex flex-1 flex-col min-w-0 h-full overflow-hidden"
            style={{ backgroundColor: "var(--bg-app)" }}
          >
            {selectedNotePath && noteMeta ? (
              <>
                {/* Preview Header (p=12 18, gap=6) */}
                <div
                  className="flex flex-col gap-[6px] border-b px-[18px] py-[12px] shrink-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {/* Breadcrumb Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex items-center gap-[4px] font-mono text-[10px] truncate"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {selectedNotePath.split("/").map((seg, idx, arr) => (
                        <span key={idx} className="flex items-center gap-[4px]">
                          {idx > 0 && <span>/</span>}
                          <span
                            style={{
                              color:
                                idx === arr.length - 1
                                  ? "var(--text-secondary)"
                                  : "var(--text-tertiary)",
                            }}
                          >
                            {seg}
                          </span>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-[4px] shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleFavoriteNote(selectedNotePath)}
                        title={isFav ? "取消收藏" : "收藏笔记"}
                        className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border cursor-pointer"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          color: isFav ? "var(--warn)" : "var(--text-tertiary)",
                        }}
                      >
                        <Star
                          className={`h-[11px] w-[11px] ${isFav ? "fill-current" : ""}`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setVaultViewType((v) =>
                            v === "preview" ? "edit" : "preview"
                          )
                        }
                        className="flex h-[22px] items-center gap-1 rounded-[5px] border px-2 text-[10.5px] cursor-pointer"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {vaultViewType === "preview" ? (
                          <>
                            <Code2 className="h-[10px] w-[10px]" />
                            <span>编辑源码</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-[10px] w-[10px]" />
                            <span>所见即所得</span>
                          </>
                        )}
                      </button>

                      {selectedNoteDirty && (
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() => runAction(saveSelectedNote)}
                          className="flex h-[22px] items-center gap-1 rounded-[5px] px-2 text-[10.5px] font-medium text-white cursor-pointer disabled:opacity-50"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          <Save className="h-[10px] w-[10px]" />
                          <span>保存</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Note Title (18px) */}
                  <h2
                    className="m-0 text-[18px] font-semibold leading-snug truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {noteMeta.title}
                  </h2>

                  {/* Note Meta Row */}
                  <div className="flex flex-wrap items-center gap-[8px]">
                    <span
                      className="font-mono text-[9.5px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {noteMeta.sizeLabel} · {noteMeta.lineCount} 行
                      {selectedNoteDirty ? " · 未保存" : ""}
                    </span>
                    {noteMeta.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-[4px]">
                        {noteMeta.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border px-[6px] py-[1px] font-mono text-[9px]"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--accent-text)",
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Preview Doc or Monaco Editor */}
                <div
                  key={`vault-${selectedNotePath}-${vaultViewType}`}
                  className="crysto-view-enter flex-1 min-h-0"
                >
                  {vaultViewType === "preview" ? (
                    <MarkdownPreview
                      content={selectedNoteContent}
                      editable
                      onChange={setSelectedNoteContent}
                      onSave={() => runAction(saveSelectedNote)}
                      sourcePath={selectedNotePath}
                    />
                  ) : (
                    <MonacoEditorView
                      value={selectedNoteContent}
                      onChange={setSelectedNoteContent}
                    />
                  )}
                </div>

                {/* Backlinks Footer (p=10 18, border-top) */}
                <div
                  className="flex flex-col gap-[6px] border-t px-[18px] py-[10px] shrink-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div
                    className="flex items-center gap-[5px] text-[9.5px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <Link2 className="h-[9px] w-[9px]" />
                    <span>被引用 {backlinks.length} 次</span>
                  </div>
                  {backlinks.length > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {backlinks.map((bp) => {
                        const parts = bp.split("/");
                        const file = parts.pop() || bp;
                        const folder = parts.length > 0 ? `${parts.join("/")}/` : "";
                        return (
                          <button
                            key={bp}
                            type="button"
                            onClick={() => openNote(bp)}
                            className="flex items-center gap-[5px] py-[2px] text-[9.5px] font-mono cursor-pointer hover:underline"
                          >
                            <FileText
                              className="h-[9px] w-[9px]"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                            {folder && (
                              <span style={{ color: "var(--text-tertiary)" }}>
                                {folder}
                              </span>
                            )}
                            <span style={{ color: "var(--text-secondary)" }}>
                              {file}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div
                className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-xs"
                style={{ color: "var(--text-tertiary)" }}
              >
                <Library className="h-6 w-6 opacity-50" />
                <span>从左侧笔记目录选择一篇 Markdown 笔记进行阅读或编辑</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 3: Git History & Rollback */}
      {activeRightMode === "history" && (
        <div
          key="mode-history"
          className="crysto-view-enter flex flex-1 min-h-0 overflow-hidden"
        >
          <GitHistoryView />
        </div>
      )}

      {/* Bottom IDE Status Bar (22px, bg-panel) */}
      <footer
        className="flex h-[22px] shrink-0 items-center justify-between border-t px-3 text-[9.5px] select-none"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
          color: "var(--text-tertiary)",
        }}
      >
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 font-mono">
            <GitBranch className="h-[10px] w-[10px]" />
            <span>{gitStatus?.isRepo ? gitStatus.branch || "main" : "no-git"}</span>
          </span>
          <span style={{ color: "var(--border-strong)" }}>|</span>
          <span>
            {pendingChanges.length > 0
              ? `共 ${pendingChanges.length} 项待审阅变更`
              : "工作区已同步"}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono">UTF-8 · LF · Markdown</span>
          {gitStatus?.isRepo && autoGitCommit && (
            <span
              className="flex items-center gap-[3px] rounded-[3px] px-[5px] py-[1px]"
              style={{
                backgroundColor: "var(--add-bg)",
                color: "var(--add)",
              }}
            >
              <ShieldCheck className="h-[9px] w-[9px]" />
              <span>自动快照已开启</span>
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
