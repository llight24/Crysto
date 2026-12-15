import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  FileDiff,
  FileText,
  History,
  Link,
  MoreHorizontal,
  Save,
  Star,
} from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import { MonacoDiffView } from "./MonacoDiffView";
import { MonacoEditorView } from "./MonacoEditorView";
import { MarkdownPreview } from "./MarkdownPreview";
import { RenderedMarkdownDiff } from "./RenderedMarkdownDiff";
import { VaultAiFloatingAssistant } from "./VaultAiFloatingAssistant";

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

  const charCount = content.replace(/\s+/g, "").length;
  return { title, tags, charCount, lineCount: lines.length };
}

type DiffTabMode = "inline" | "split" | "source";

export function ReviewPane({ mode }: { mode: "review" | "vault" }) {
  const {
    pendingChanges,
    activeChangeId,
    selectedNotePath,
    selectedNoteContent,
    selectedNoteDirty,
    favoriteNotes,
    gitStatus,
    gitCommits,
    setActiveRightMode,
    toggleFavoriteNote,
    updateProposedContent,
    acceptChange,
    rejectChange,
    openNote,
    setSelectedNoteContent,
    saveSelectedNote,
    refreshGit,
  } = useVaultStore();
  const { settings } = useSettingsStore();
  const { vaultPath, autoGitCommit } = settings;

  const [diffMode, setDiffMode] = useState<DiffTabMode>("inline");
  const [hunkCount, setHunkCount] = useState(0);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [backlinks, setBacklinks] = useState<string[]>([]);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const activeChange = useMemo(
    () =>
      pendingChanges.find((c) => c.id === activeChangeId) ??
      pendingChanges[0] ??
      null,
    [pendingChanges, activeChangeId]
  );

  // Close more menu on outside click
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [moreMenuOpen]);

  // Scan backlinks for the active Vault note
  useEffect(() => {
    if (mode !== "vault" || !vaultPath || !selectedNotePath) {
      setBacklinks([]);
      return;
    }
    const stem =
      selectedNotePath
        .split("/")
        .pop()
        ?.replace(/\.(md|markdown)$/i, "") || "";
    if (!stem) {
      setBacklinks([]);
      return;
    }
    let cancelled = false;
    tauriApi
      .searchNotes(vaultPath, stem)
      .then((hits) => {
        if (cancelled) return;
        const refs = Array.from(
          new Set(
            hits
              .map((h) => h.path)
              .filter((p) => p !== selectedNotePath)
          )
        );
        setBacklinks(refs);
      })
      .catch(() => {
        if (!cancelled) setBacklinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, vaultPath, selectedNotePath]);

  const handleHunkCountChange = useCallback((count: number) => {
    setHunkCount(count);
  }, []);

  const runAction = async (fn: () => Promise<void>) => {
    setProcessing(true);
    try {
      await fn();
    } finally {
      setProcessing(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!selectedNotePath) return;
    const fileName = selectedNotePath.split("/").pop() || "note.md";
    const blob = new Blob([selectedNoteContent], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setMoreMenuOpen(false);
  };

  const handleCopyNoteLink = async () => {
    if (!selectedNotePath) return;
    const stem =
      selectedNotePath
        .split("/")
        .pop()
        ?.replace(/\.(md|markdown)$/i, "") || selectedNotePath;
    try {
      await navigator.clipboard.writeText(`[[${stem}]]`);
    } catch {
      // ignore
    }
    setMoreMenuOpen(false);
  };

  const latestCommitShort = gitCommits[0]?.shortHash ?? null;
  const branchLabel = gitStatus?.isRepo
    ? `${gitStatus.branch || "main"}${latestCommitShort ? ` · ${latestCommitShort}` : ""}`
    : "未初始化 Git";

  const footerBar = (statusText: string) => (
    <footer
      className="flex shrink-0 items-center justify-between gap-[10px] select-none"
      style={{
        paddingLeft: "var(--statusbar-px)",
        paddingRight: "var(--statusbar-px)",
        paddingTop: "var(--statusbar-py)",
        paddingBottom: "var(--statusbar-inset)",
      }}
    >
      <div className="flex items-center gap-[10px] shrink-0">
        <div
          className="inline-flex items-center gap-[6px] rounded-full border px-[10px] py-[4px] shrink-0"
          style={{
            backgroundColor: "var(--add-bg)",
            borderColor: "var(--add-line)",
            boxShadow: "var(--shadow-island)",
          }}
        >
          <span
            className="inline-block h-[8px] w-[8px] rounded-full"
            style={{ backgroundColor: "var(--mark-add)" }}
          />
          <span
            className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
            style={{ color: "var(--add-text)" }}
          >
            {branchLabel}
          </span>
        </div>
        <span
          className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
          style={{ color: "var(--text-secondary)" }}
        >
          {statusText}
        </span>
      </div>

      <div className="flex items-center gap-[10px] shrink-0">
        <span
          className="font-mono text-[11px] leading-[16px] font-medium"
          style={{ color: "var(--text-tertiary)" }}
        >
          UTF-8 · LF · Markdown
        </span>
        <span
          className="text-[11px] leading-[16px]"
          style={{
            color: autoGitCommit ? "var(--add-text)" : "var(--text-tertiary)",
          }}
        >
          {autoGitCommit ? "自动快照已开启" : "手动快照模式"}
        </span>
      </div>
    </footer>
  );

  // =========================================================================
  // VIEW 1: Diff Review Workbench (exact Stitch 01_workspace Pane 3)
  // =========================================================================
  if (mode === "review") {
    const actionBadge =
      activeChange?.action === "create"
        ? { letter: "A", bg: "var(--add-bg)", fg: "var(--add-text)" }
        : activeChange?.action === "delete"
          ? { letter: "D", bg: "var(--del-bg)", fg: "var(--del-text)" }
          : { letter: "M", bg: "var(--mod-bg)", fg: "var(--mod-text)" };

    const activeTitle = activeChange
      ? parseNoteMetadata(activeChange.path, activeChange.proposedContent).title
      : "";

    return (
      <main className="crysto-island flex h-full w-full flex-col justify-between overflow-hidden min-w-0">
        {!activeChange ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-[12px] p-[36px] text-center">
            <div
              className="flex h-[52px] w-[52px] items-center justify-center rounded-[16px] border"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border-default)",
                color: "var(--accent)",
              }}
            >
              <FileDiff className="h-[22px] w-[22px]" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-[4px]">
              <span
                className="text-[16px] font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                暂无待审阅的变更提案
              </span>
              <span
                className="text-[13px]"
                style={{ color: "var(--text-secondary)" }}
              >
                在左侧与 AI 对话整理笔记后，变更 Diff 会自动出现在这里
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 flex-col">
            {/* Single Unified Workbench Header */}
            <div
              className="flex flex-wrap shrink-0 items-center justify-between gap-[12px] border-b select-none"
              style={{
                borderColor: "var(--border-subtle)",
                padding: "var(--reader-header-py) var(--reader-header-px)",
              }}
            >
              <div className="flex items-center gap-[10px] min-w-0">
                <span
                  className="rounded-[8px] px-[10px] py-[4px] font-mono text-[11px] leading-[16px] font-medium shrink-0"
                  style={{
                    backgroundColor: actionBadge.bg,
                    color: actionBadge.fg,
                  }}
                >
                  {actionBadge.letter}
                </span>
                <span
                  className="truncate font-mono text-[12px] leading-[19px]"
                  style={{ color: "var(--text-primary)" }}
                  title={activeChange.path}
                >
                  {activeChange.path}
                </span>
                {latestCommitShort && (
                  <span
                    className="font-mono text-[11px] leading-[16px] font-medium shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {latestCommitShort}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-[16px] shrink-0">
                {/* Diff Mode Switcher */}
                <div
                  role="tablist"
                  aria-label="Diff 视图模式"
                  className="inline-flex items-center gap-[6px] rounded-full border p-[4px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {(
                    [
                      { id: "inline", label: "审阅预览" },
                      { id: "split", label: "并排对比" },
                      { id: "source", label: "源码" },
                    ] as const
                  ).map((item) => {
                    const active = diffMode === item.id;
                    return (
                      <button
                        key={item.id}
                        role="tab"
                        type="button"
                        aria-selected={active}
                        onClick={() => setDiffMode(item.id)}
                        className="rounded-full border px-[12px] py-[4px] text-[11px] leading-[16px] font-medium cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active
                            ? "var(--bg-surface)"
                            : "transparent",
                          borderColor: active
                            ? "var(--border-default)"
                            : "transparent",
                          color: active
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                          boxShadow: active ? "var(--shadow-island)" : undefined,
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Review Actions */}
                <div className="flex items-center gap-[10px]">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() =>
                      runAction(() => rejectChange(activeChange.id))
                    }
                    className="rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--del-bg)",
                      borderColor: "var(--del-line)",
                      color: "var(--del-text)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    拒绝
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() =>
                      runAction(() => acceptChange(activeChange.id))
                    }
                    className="inline-flex items-center gap-[6px] rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--accent)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <Check className="h-[15px] w-[15px]" aria-hidden="true" />
                    <span>接受并写入</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Diff Document Canvas */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
              {diffMode === "inline" && (
                <div
                  className="flex-1 min-h-0 overflow-y-auto"
                  style={{ padding: "var(--reader-py) var(--reader-px)" }}
                >
                  <div className="mx-auto flex max-w-3xl flex-col gap-[24px]">
                    <div
                      className="flex items-center justify-between border-b pb-[16px]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <h2
                        className="m-0 text-[24px] leading-[32px] font-bold tracking-[-0.25px]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {activeTitle}
                      </h2>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        写入前自动创建 Git 快照
                      </span>
                    </div>

                    <RenderedMarkdownDiff
                      original={activeChange.originalContent}
                      modified={activeChange.proposedContent}
                      mode="review"
                      sideBySide={false}
                      activeHunk={0}
                      onHunkCountChange={handleHunkCountChange}
                    />
                  </div>
                </div>
              )}

              {diffMode === "split" && (
                <div className="flex-1 min-h-0 overflow-hidden">
                  <MonacoDiffView
                    key={activeChange.id}
                    original={activeChange.originalContent}
                    modified={activeChange.proposedContent}
                    renderSideBySide={true}
                    editable={activeChange.action !== "delete"}
                    onModifiedChange={(val) =>
                      updateProposedContent(activeChange.id, val)
                    }
                    onDiffCountChange={handleHunkCountChange}
                  />
                </div>
              )}

              {diffMode === "source" && (
                <div className="flex-1 min-h-0 overflow-hidden">
                  <MonacoEditorView
                    value={activeChange.proposedContent}
                    readOnly={activeChange.action === "delete"}
                    onChange={(val) =>
                      updateProposedContent(activeChange.id, val)
                    }
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {footerBar(
          pendingChanges.length > 0
            ? `${hunkCount || pendingChanges.length} 处变更 · ${pendingChanges.length} 项待确认`
            : "工作区暂无待审阅变更"
        )}
      </main>
    );
  }

  // =========================================================================
  // VIEW 2: Vault Note Reader & Editor (exact Stitch 02_vault_reader Right Pane)
  // =========================================================================
  const meta = selectedNotePath
    ? parseNoteMetadata(selectedNotePath, selectedNoteContent)
    : null;
  const isFav = selectedNotePath
    ? favoriteNotes.includes(selectedNotePath)
    : false;

  return (
    <main className="crysto-island relative flex h-full w-full flex-col justify-between overflow-hidden min-w-0">
      {!selectedNotePath ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-[12px] p-[36px] text-center">
          <div
            className="flex h-[52px] w-[52px] items-center justify-center rounded-[16px] border"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              color: "var(--accent)",
            }}
          >
            <FileText className="h-[22px] w-[22px]" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-[4px]">
            <span
              className="text-[16px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              从左侧目录选择一篇笔记
            </span>
            <span
              className="text-[13px]"
              style={{ color: "var(--text-secondary)" }}
            >
              支持正文排版阅读、实时编辑与双向链接跳转
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 flex-col">
          {/* Note Header Toolbar (exact Stitch 02_vault_reader) */}
          <div
            className="flex flex-wrap shrink-0 items-center justify-between gap-[12px] border-b select-none"
            style={{
              borderColor: "var(--border-subtle)",
              padding: "var(--reader-header-py) var(--reader-header-px)",
            }}
          >
            <div className="flex items-center gap-[10px] min-w-0">
              <FileText
                className="h-[18px] w-[18px] shrink-0"
                style={{ color: "var(--accent)" }}
                aria-hidden="true"
              />
              <span
                className="truncate font-mono text-[12px] leading-[19px]"
                style={{ color: "var(--text-primary)" }}
                title={selectedNotePath}
              >
                {selectedNotePath}
              </span>
              {meta && (
                <span
                  className="shrink-0 rounded-full border px-[10px] py-[4px] text-[11px] leading-[16px] tabular-nums"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {meta.charCount.toLocaleString()} 字 · {meta.lineCount} 行
                </span>
              )}
            </div>

            <div className="flex items-center gap-[10px] shrink-0">
              <button
                type="button"
                onClick={() => {
                  refreshGit(selectedNotePath);
                  setActiveRightMode("history");
                }}
                className="inline-flex items-center gap-[6px] rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-primary)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                <History className="h-[15px] w-[15px]" aria-hidden="true" />
                <span>历史版本</span>
              </button>

              {selectedNoteDirty && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => runAction(saveSelectedNote)}
                  className="inline-flex items-center gap-[6px] rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <Save className="h-[15px] w-[15px]" aria-hidden="true" />
                  <span>保存</span>
                </button>
              )}

              {/* More Actions Popover */}
              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="true"
                  aria-expanded={moreMenuOpen}
                  aria-label="更多笔记操作"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-[12px] border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-primary)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <MoreHorizontal
                    className="h-[17px] w-[17px]"
                    aria-hidden="true"
                  />
                </button>

                {moreMenuOpen && (
                  <ul
                    role="menu"
                    className="crysto-menu absolute right-0 mt-[10px] z-20 flex w-[240px] flex-col gap-[4px] rounded-[20px] border p-[6px] list-none"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-popover)",
                    }}
                  >
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          toggleFavoriteNote(selectedNotePath);
                          setMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-[10px] rounded-[12px] px-[16px] py-[10px] text-left text-[14px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <Star
                          className={`h-[16px] w-[16px] shrink-0 ${
                            isFav ? "fill-current" : ""
                          }`}
                          style={{
                            color: isFav
                              ? "var(--mark-warn)"
                              : "var(--text-secondary)",
                          }}
                        />
                        <span>{isFav ? "取消收藏" : "添加到收藏"}</span>
                      </button>
                    </li>
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleCopyNoteLink}
                        className="flex w-full items-center gap-[10px] rounded-[12px] px-[16px] py-[10px] text-left text-[14px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <Link
                          className="h-[16px] w-[16px] shrink-0"
                          style={{ color: "var(--text-secondary)" }}
                        />
                        <span>复制笔记链接</span>
                      </button>
                    </li>
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleExportMarkdown}
                        className="flex w-full items-center gap-[10px] rounded-[12px] px-[16px] py-[10px] text-left text-[14px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <Download
                          className="h-[16px] w-[16px] shrink-0"
                          style={{ color: "var(--text-secondary)" }}
                        />
                        <span>导出 Markdown</span>
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Direct WYSIWYG Markdown Article Body */}
          <div
            className="flex-1 min-h-0 overflow-y-auto"
            style={{ padding: "var(--reader-py) var(--reader-px)" }}
          >
            <article
              className="mx-auto flex max-w-3xl flex-col"
              style={{ gap: "var(--panel-pad)" }}
            >
              {meta && (
                <div
                  className="flex flex-col gap-[14px] border-b pb-[20px]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <h1
                    className="m-0 text-[24px] leading-[32px] font-bold tracking-[-0.25px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {meta.title}
                  </h1>
                  {meta.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-[10px]">
                      {meta.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full px-[10px] py-[4px] font-mono text-[11px] leading-[16px] font-medium"
                          style={{
                            backgroundColor: "var(--mod-bg)",
                            color: "var(--accent-text)",
                          }}
                        >
                          #{tag.replace(/^#/, "")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <MarkdownPreview
                key={selectedNotePath}
                content={selectedNoteContent}
                editable={true}
                embedded={true}
                sourcePath={selectedNotePath}
                onChange={(val) => setSelectedNoteContent(val)}
                onSave={() => void runAction(saveSelectedNote)}
              />

              {/* Backlinks Card (exact Stitch 02_vault_reader) */}
              {backlinks.length > 0 && (
                <section
                  className="flex flex-col gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      被引用 {backlinks.length} 次
                    </span>
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      双向链接
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-[14px] md:grid-cols-2">
                    {backlinks.map((refPath) => (
                      <button
                        key={refPath}
                        type="button"
                        onClick={() => openNote(refPath)}
                        className="flex flex-col gap-[6px] rounded-[16px] border p-[16px] text-left cursor-pointer transition-colors hover:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        <span
                          className="truncate font-mono text-[12px] leading-[19px]"
                          style={{ color: "var(--accent-text)" }}
                        >
                          {refPath}
                        </span>
                        <span
                          className="text-[11px] leading-[16px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          点击跳转查看引用上下文
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </article>
          </div>
        </div>
      )}

      <VaultAiFloatingAssistant />

      {footerBar(
        selectedNotePath
          ? selectedNoteDirty
            ? "未保存更改"
            : "已同步至本地磁盘"
          : "本地索引正常"
      )}
    </main>
  );
}
