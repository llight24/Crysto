import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Code,
  Columns2,
  Download,
  Eye,
  FileDiff,
  FileText,
  GitBranch,
  GitCommitHorizontal,
  History,
  Italic,
  Library,
  Link,
  Link2,
  List,
  ListTodo,
  MoreHorizontal,
  Save,
  Star,
  X,
} from "lucide-react";
import {
  clampRightSidebarWidth,
  useVaultStore,
} from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import { MonacoDiffView } from "./MonacoDiffView";
import { MonacoEditorView } from "./MonacoEditorView";
import { MarkdownPreview } from "./MarkdownPreview";
import { RenderedMarkdownDiff } from "./RenderedMarkdownDiff";
import { ReviewSidebar } from "./ReviewSidebar";
import { VaultExplorer } from "./VaultExplorer";
import { GitHistoryView } from "./GitHistoryView";
import { ResizeHandle } from "../ui/ResizeHandle";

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
    pendingChanges,
    activeChangeId,
    activeRightMode,
    rightSidebarOpen,
    rightSidebarWidth,
    setRightSidebarWidth,
    persistRightSidebarWidth,
    selectedNotePath,
    selectedNoteContent,
    selectedNoteDirty,
    favoriteNotes,
    gitStatus,
    gitCommits,
    setActiveChangeId,
    setActiveRightMode,
    toggleFavoriteNote,
    updateProposedContent,
    acceptChange,
    rejectChange,
    acceptAllChanges,
    rejectAllChanges,
    openNote,
    setSelectedNoteContent,
    saveSelectedNote,
    refreshGit,
  } = useVaultStore();
  const { settings } = useSettingsStore();
  const { vaultPath, autoGitCommit } = settings;

  const [reviewStage, setReviewStage] = useState<"review" | "preview">("preview");
  const [sideBySide, setSideBySide] = useState(false);
  const [outputMode, setOutputMode] = useState<"rendered" | "source">("rendered");
  const [hunkCount, setHunkCount] = useState(0);
  const [activeHunk, setActiveHunk] = useState(0);
  const [vaultViewType, setVaultViewType] = useState<"preview" | "edit">("preview");
  const [openNoteTabs, setOpenNoteTabs] = useState<string[]>([]);
  const [headingMenuOpen, setHeadingMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [backlinks, setBacklinks] = useState<string[]>([]);
  const reviewPaneRef = useRef<HTMLDivElement>(null);
  const vaultEditorRef = useRef<Editor | null>(null);
  const headingMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const reviewToolbarRef = useRef<HTMLDivElement>(null);
  const jumpToolbarRef = useRef<HTMLDivElement>(null);

  // Track opened Vault notes as pill tabs
  useEffect(() => {
    if (!selectedNotePath) return;
    setOpenNoteTabs((prev) =>
      prev.includes(selectedNotePath) ? prev : [...prev, selectedNotePath]
    );
  }, [selectedNotePath]);

  // Close Vault toolbar dropdowns on outside click
  useEffect(() => {
    if (!headingMenuOpen && !moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        headingMenuOpen &&
        headingMenuRef.current &&
        !headingMenuRef.current.contains(target)
      ) {
        setHeadingMenuOpen(false);
      }
      if (
        moreMenuOpen &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target)
      ) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [headingMenuOpen, moreMenuOpen]);

  const handleCloseNoteTab = (tabPath: string) => {
    setOpenNoteTabs((prev) => {
      const next = prev.filter((p) => p !== tabPath);
      if (tabPath === selectedNotePath && next.length > 0) {
        openNote(next[next.length - 1]).catch(() => {});
      }
      return next;
    });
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
      // ignore clipboard errors
    }
    setMoreMenuOpen(false);
  };

  const handleInsertLink = () => {
    const ed = vaultEditorRef.current;
    if (!ed) return;
    const prevUrl = (ed.getAttributes("link").href as string) || "";
    const url = window.prompt("输入链接 URL", prevUrl || "https://");
    if (url === null) return;
    if (url.trim() === "") {
      ed.chain().focus().unsetLink().run();
    } else {
      ed.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
    }
  };

  useEffect(() => {
    const el = reviewPaneRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        setRightSidebarWidth((prev) => clampRightSidebarWidth(prev, w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [setRightSidebarWidth]);

  const diffNavRef = useRef<{ next: () => void; prev: () => void } | null>(null);

  const activeChange = useMemo(
    () =>
      pendingChanges.find((c) => c.id === activeChangeId) ??
      pendingChanges[0] ??
      null,
    [pendingChanges, activeChangeId]
  );

  // Reset diff navigation index when switching active change or view mode
  useEffect(() => {
    setActiveHunk(0);
  }, [activeChange?.id, outputMode, reviewStage]);

  // Roving tabindex fallback for role="toolbar" when native focusgroup is unsupported
  useEffect(() => {
    if ("focusGroup" in HTMLElement.prototype) return;

    const cleanups: Array<() => void> = [];
    const bindToolbar = (bar: HTMLDivElement | null) => {
      if (!bar) return;
      const getItems = () =>
        Array.from(bar.querySelectorAll<HTMLButtonElement>("button"));
      const items = getItems();
      if (items.length === 0) return;

      items.forEach((b, i) => {
        b.tabIndex = i === 0 ? 0 : -1;
      });

      const onFocusIn = (e: FocusEvent) => {
        const target = e.target as HTMLButtonElement | null;
        const currentItems = getItems();
        if (target && currentItems.includes(target)) {
          currentItems.forEach((b) => {
            b.tabIndex = b === target ? 0 : -1;
          });
        }
      };

      const onKeyDown = (e: KeyboardEvent) => {
        const currentItems = getItems();
        const activeIdx = currentItems.indexOf(
          document.activeElement as HTMLButtonElement
        );
        if (activeIdx === -1 || currentItems.length === 0) return;

        const vertical = bar.getAttribute("aria-orientation") === "vertical";
        const rtl = getComputedStyle(bar).direction === "rtl";
        const stepMap: Record<string, number> = vertical
          ? { ArrowDown: 1, ArrowUp: -1 }
          : { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };

        let nextIdx: number | null = null;
        if (e.key in stepMap) {
          nextIdx =
            (activeIdx + stepMap[e.key] + currentItems.length) %
            currentItems.length;
        } else if (e.key === "Home") {
          nextIdx = 0;
        } else if (e.key === "End") {
          nextIdx = currentItems.length - 1;
        }

        if (nextIdx !== null) {
          e.preventDefault();
          currentItems[nextIdx]?.focus();
        }
      };

      bar.addEventListener("focusin", onFocusIn);
      bar.addEventListener("keydown", onKeyDown);
      cleanups.push(() => {
        bar.removeEventListener("focusin", onFocusIn);
        bar.removeEventListener("keydown", onKeyDown);
      });
    };

    bindToolbar(reviewToolbarRef.current);
    bindToolbar(jumpToolbarRef.current);
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [activeRightMode, activeChange?.id, reviewStage, outputMode]);

  const handleHunkCountChange = useCallback((count: number) => {
    setHunkCount(count);
    setActiveHunk((prev) => {
      if (count <= 0) return 0;
      return prev > count ? count : prev;
    });
  }, []);

  const handlePrevHunk = useCallback(() => {
    if (hunkCount <= 0) return;
    if (outputMode === "source" && reviewStage === "review") {
      diffNavRef.current?.prev();
    }
    setActiveHunk((prev) => (prev <= 1 ? hunkCount : prev - 1));
  }, [hunkCount, outputMode, reviewStage]);

  const handleNextHunk = useCallback(() => {
    if (hunkCount <= 0) return;
    if (outputMode === "source" && reviewStage === "review") {
      diffNavRef.current?.next();
    }
    setActiveHunk((prev) => (prev >= hunkCount || prev <= 0 ? 1 : prev + 1));
  }, [hunkCount, outputMode, reviewStage]);

  const baseCommitShort = gitCommits[0]?.shortHash ?? null;

  const docHeadLabel = useMemo(() => {
    if (outputMode === "rendered") {
      return "Markdown 预览 · 纯文本视图";
    }
    return "Markdown 预览 · 源码视图";
  }, [outputMode]);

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

  // Shared Crysto 2.0 Mode Segmented pill (h=44, r=24, shadow-float-pill)
  const modeSegmentedPill = (
    <div
      role="tablist"
      aria-label="工作区模式"
      className="flex h-[44px] shrink-0 items-center gap-[3px] rounded-[24px] border p-[6px] whitespace-nowrap select-none"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-default)",
        boxShadow: "var(--shadow-float-pill)",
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
            role="tab"
            aria-selected={active}
            onClick={() => setActiveRightMode(tab.id)}
            className={`flex h-[32px] shrink-0 items-center gap-[5px] rounded-[18px] px-[15px] text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
              active
                ? "font-semibold"
                : "font-normal hover:bg-[var(--bg-hover)]"
            }`}
            style={{
              backgroundColor: active ? "var(--accent)" : "transparent",
              color: active ? "#FFFFFF" : "var(--text-secondary)",
            }}
          >
            <span>{tab.label}</span>
            {tab.badge !== null && (
              <span
                className="rounded-full px-[5px] font-mono text-[11px] font-normal"
                style={{
                  backgroundColor: active
                    ? "rgba(255, 255, 255, 0.21)"
                    : "var(--accent-soft)",
                  color: active ? "#FFFFFF" : "var(--accent-text)",
                }}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      ref={reviewPaneRef}
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-app)" }}
    >
      {/* Mode 1: Diff Review (+ collapsible 338px 审阅侧栏 matching Q1Lw9Y) */}
      {activeRightMode === "review" && (
        <div
          key="mode-review"
          className="crysto-view-enter flex flex-1 min-h-0 overflow-hidden"
        >
          <div className="relative flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden">
          {pendingChanges.length === 0 ? (
            <div className="relative flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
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
              <div className="text-[14px] font-semibold">
                当前没有待审阅的笔记变更
              </div>
              <p
                className="max-w-sm text-xs leading-relaxed"
                style={{ color: "var(--text-secondary)" }}
              >
                在左侧输入文本、网页链接或截图并发送后，AI
                整理的 Markdown 变更会进入此处供你审阅，确认后写入本地文件并自动生成 Git 快照。
              </p>
              <button
                type="button"
                onClick={() => setActiveRightMode("vault")}
                className="rounded-[9px] border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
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
              {/* File Tabs (52px, bg-input, pill tabs r=16, exact Crysto 2.0 spec) */}
              <div
                className="flex h-[52px] items-center gap-[6px] border-b px-[18px] shrink-0 select-none overflow-hidden"
                style={{
                  backgroundColor: "var(--bg-input)",
                  borderColor: "var(--border-default)",
                }}
              >
                <div className="flex flex-1 min-w-0 items-center gap-[6px] overflow-x-auto">
                  {pendingChanges.map((ch) => {
                    const isActive = activeChange?.id === ch.id;
                    const badgeBg =
                      ch.action === "create"
                        ? "var(--add-bg)"
                        : ch.action === "delete"
                          ? "var(--del-bg)"
                          : "var(--mod-bg)";
                    const badgeFg =
                      ch.action === "create"
                        ? "var(--add-text)"
                        : ch.action === "delete"
                          ? "var(--del-text)"
                          : "var(--mod-text)";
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
                        className="group flex h-[32px] items-center gap-[6px] rounded-[16px] border px-[11px] shrink-0 cursor-pointer transition-colors"
                        style={{
                          backgroundColor: isActive
                            ? "var(--bg-surface)"
                            : "transparent",
                          borderColor: isActive
                            ? "var(--border-default)"
                            : "transparent",
                          color: isActive
                            ? "var(--text-primary)"
                            : "var(--text-tertiary)",
                        }}
                      >
                        <span
                          className="flex h-[13px] w-[13px] items-center justify-center rounded-[3px] font-mono text-[8.5px] font-semibold shrink-0"
                          style={{ backgroundColor: badgeBg, color: badgeFg }}
                        >
                          {badgeLetter}
                        </span>
                        <span
                          className={`max-w-[190px] truncate text-[12px] ${
                            isActive ? "font-medium" : "font-normal"
                          }`}
                        >
                          {ch.path}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            runAction(() => rejectChange(ch.id));
                          }}
                          title="拒绝此变更"
                          className={`rounded p-0.5 cursor-pointer transition-opacity ${
                            isActive
                              ? "opacity-75 hover:opacity-100"
                              : "opacity-0 group-hover:opacity-65 hover:!opacity-100"
                          }`}
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          <X className="h-[10px] w-[10px]" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Tabs Batch Actions (exact Crysto 2.0 spec) */}
                <div className="flex items-center gap-[4px] pl-[10px] shrink-0">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => runAction(rejectAllChanges)}
                    className="flex items-center gap-[4px] rounded-[5px] border px-[7px] py-[4px] text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{
                      backgroundColor: "transparent",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    <X
                      className="h-[11px] w-[11px]"
                      style={{ color: "var(--text-tertiary)" }}
                    />
                    <span>全部拒绝</span>
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => runAction(acceptAllChanges)}
                    className="flex items-center gap-[4px] rounded-[5px] border px-[7px] py-[4px] text-[11px] font-medium cursor-pointer transition-colors hover:opacity-90 disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      borderColor: "var(--accent-line)",
                      color: "var(--accent-text)",
                    }}
                  >
                    <CheckCheck className="h-[11px] w-[11px]" />
                    <span>全部接受</span>
                  </button>
                </div>
              </div>

              {/* Review Toolbar (62px, bg-app, bg-rail toggle tracks, exact Crysto 2.0 spec) */}
              {activeChange && (
                <div
                  className="flex min-h-[62px] flex-wrap items-center justify-between gap-x-[10px] gap-y-[8px] border-b px-[22px] py-[8px] shrink-0 select-none"
                  style={{
                    backgroundColor: "var(--bg-app)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {/* Review Info (single-row path + base commit chip) */}
                  <div className="flex items-center gap-[6px] min-w-0 max-w-[280px]">
                    <FileText
                      className="h-[11px] w-[11px] shrink-0"
                      style={{ color: "var(--text-tertiary)" }}
                      aria-hidden="true"
                    />
                    <span
                      className="truncate font-mono text-[11.5px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                      title={activeChange.path}
                    >
                      {activeChange.path}
                    </span>
                    {baseCommitShort && (
                      <span
                        className="flex items-center gap-[4px] rounded-[3px] border px-[5px] py-[1px] shrink-0"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-tertiary)",
                        }}
                        title={`基线提交 ${baseCommitShort}`}
                      >
                        <GitCommitHorizontal
                          className="h-[9px] w-[9px]"
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[11px]">
                          {baseCommitShort}
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Review Controls (bg-rail tracks, r=10, p=3, button h=26 r=8) */}
                  <div
                    ref={reviewToolbarRef}
                    role="toolbar"
                    aria-label="变更视图控制"
                    {...({ focusgroup: "toolbar wrap" } as Record<
                      string,
                      string
                    >)}
                    className="flex flex-wrap items-center gap-[8px] shrink-0"
                  >
                    {/* Stage Toggle: 审阅 / 预览 */}
                    <div
                      role="group"
                      aria-label="审阅模式"
                      className="flex items-center gap-[1px] rounded-[10px] p-[3px]"
                      style={{ backgroundColor: "var(--rail)" }}
                    >
                      {(
                        [
                          { id: "review", label: "审阅" },
                          { id: "preview", label: "预览" },
                        ] as const
                      ).map((item) => {
                        const active = reviewStage === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setReviewStage(item.id)}
                            className={`crysto-toolbar-toggle flex min-h-[26px] items-center rounded-[8px] px-[9px] text-[11px] cursor-pointer ${
                              active ? "font-medium" : "font-normal"
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* View Mode Toggle: 并排 / 行内 */}
                    <div
                      role="group"
                      aria-label="对比布局"
                      className="flex items-center gap-[1px] rounded-[10px] p-[3px]"
                      style={{ backgroundColor: "var(--rail)" }}
                    >
                      <button
                        type="button"
                        aria-pressed={sideBySide}
                        onClick={() => setSideBySide(true)}
                        className={`crysto-toolbar-toggle flex min-h-[26px] items-center gap-[4px] rounded-[8px] px-[9px] text-[11px] cursor-pointer ${
                          sideBySide ? "font-medium" : "font-normal"
                        }`}
                      >
                        <Columns2
                          className="h-[11px] w-[11px]"
                          aria-hidden="true"
                        />
                        <span>并排</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={!sideBySide}
                        onClick={() => setSideBySide(false)}
                        className={`crysto-toolbar-toggle flex min-h-[26px] items-center gap-[4px] rounded-[8px] px-[9px] text-[11px] cursor-pointer ${
                          !sideBySide ? "font-medium" : "font-normal"
                        }`}
                      >
                        <List
                          className="h-[11px] w-[11px]"
                          aria-hidden="true"
                        />
                        <span>行内</span>
                      </button>
                    </div>

                    {/* Output Toggle: 渲染 / 源码 */}
                    <div
                      role="group"
                      aria-label="视图格式"
                      className="flex items-center gap-[1px] rounded-[10px] p-[3px]"
                      style={{ backgroundColor: "var(--rail)" }}
                    >
                      <button
                        type="button"
                        aria-pressed={outputMode === "rendered"}
                        onClick={() => setOutputMode("rendered")}
                        className={`crysto-toolbar-toggle flex min-h-[26px] items-center gap-[4px] rounded-[8px] px-[9px] text-[11px] cursor-pointer ${
                          outputMode === "rendered"
                            ? "font-medium"
                            : "font-normal"
                        }`}
                      >
                        <Eye
                          className="h-[11px] w-[11px]"
                          aria-hidden="true"
                        />
                        <span>渲染</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={outputMode === "source"}
                        onClick={() => setOutputMode("source")}
                        className={`crysto-toolbar-toggle flex min-h-[26px] items-center gap-[4px] rounded-[8px] px-[9px] text-[11px] cursor-pointer ${
                          outputMode === "source"
                            ? "font-medium"
                            : "font-normal"
                        }`}
                      >
                        <Code
                          className="h-[11px] w-[11px]"
                          aria-hidden="true"
                        />
                        <span>源码</span>
                      </button>
                    </div>
                  </div>

                  {/* Review Actions: 拒绝 / 接受并写入 (r=9, exact Crysto 2.0 spec) */}
                  <div className="flex items-center gap-[6px] shrink-0">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        runAction(() => rejectChange(activeChange.id))
                      }
                      className="flex items-center gap-[5px] rounded-[9px] border px-[11px] py-[6px] text-[11.5px] font-medium cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      <X
                        className="h-[12px] w-[12px]"
                        style={{ color: "var(--mark-del)" }}
                        aria-hidden="true"
                      />
                      <span>拒绝</span>
                    </button>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        runAction(() => acceptChange(activeChange.id))
                      }
                      className="flex items-center gap-[5px] rounded-[9px] border px-[12px] py-[6px] text-[11.5px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-95 disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--accent)",
                        borderColor: "#5794FF55",
                      }}
                    >
                      <Check className="h-[12px] w-[12px]" aria-hidden="true" />
                      <span>接受并写入</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Diff View: Doc Head (34px, Preview mode) + Doc Flow + Floating Mode Pill + Floating Jump Controls */}
              {activeChange && (
                <div className="relative flex flex-1 flex-col min-h-0 overflow-hidden">
                  {reviewStage === "preview" && (
                    <div
                      className="flex h-[34px] shrink-0 items-center justify-between border-b px-[42px] select-none"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <div
                        className="flex items-center gap-[6px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <FileText
                          className="h-[9px] w-[9px]"
                          aria-hidden="true"
                        />
                        <span className="text-[11px]">{docHeadLabel}</span>
                      </div>

                      <div className="flex items-center gap-[12px]">
                        <div className="flex items-center gap-[5px]">
                          <span
                            className="h-[5px] w-[5px] rounded-full"
                            style={{ backgroundColor: "var(--mark-add)" }}
                          />
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            新增
                          </span>
                        </div>
                        <div className="flex items-center gap-[5px]">
                          <span
                            className="h-[5px] w-[5px] rounded-full"
                            style={{ backgroundColor: "var(--mark-warn)" }}
                          />
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            修改
                          </span>
                        </div>
                        <div className="flex items-center gap-[5px]">
                          <span
                            className="h-[5px] w-[5px] rounded-full"
                            style={{ backgroundColor: "var(--mark-del)" }}
                          />
                          <span
                            className="text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            删除
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div
                    key={`review-${activeChange.id}-${outputMode}-${reviewStage}`}
                    className="crysto-view-enter flex-1 min-h-0 overflow-hidden"
                  >
                    {outputMode === "rendered" ? (
                      <RenderedMarkdownDiff
                        original={activeChange.originalContent}
                        modified={activeChange.proposedContent}
                        mode={reviewStage}
                        sideBySide={sideBySide}
                        activeHunk={activeHunk}
                        onHunkCountChange={handleHunkCountChange}
                      />
                    ) : reviewStage === "review" ? (
                      <MonacoDiffView
                        key={activeChange.id}
                        original={activeChange.originalContent}
                        modified={activeChange.proposedContent}
                        renderSideBySide={sideBySide}
                        editable={activeChange.action !== "delete"}
                        onModifiedChange={(val) =>
                          updateProposedContent(activeChange.id, val)
                        }
                        onDiffCountChange={handleHunkCountChange}
                        diffNavigatorRef={diffNavRef}
                      />
                    ) : (
                      <MonacoEditorView
                        value={activeChange.proposedContent}
                        readOnly={activeChange.action === "delete"}
                        onChange={(val) =>
                          updateProposedContent(activeChange.id, val)
                        }
                      />
                    )}
                  </div>

                  {/* Floating Diff Jump Controls (bottom-right 34x56 r=16 capsule, exact Crysto 2.0 spec) */}
                  {(outputMode === "rendered" || reviewStage === "review") && (
                    <div
                      ref={jumpToolbarRef}
                      role="toolbar"
                      aria-orientation="vertical"
                      aria-label="变更跳转"
                      {...({ focusgroup: "toolbar wrap block" } as Record<
                        string,
                        string
                      >)}
                      className="crysto-jump-controls absolute right-[18px] bottom-[18px] z-20 flex h-[56px] w-[34px] flex-col items-center justify-center gap-[2px] rounded-[16px] border p-[2px]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                      }}
                    >
                      <button
                        type="button"
                        aria-label="上一处变更"
                        aria-disabled={hunkCount <= 0}
                        onClick={() => {
                          if (hunkCount <= 0) return;
                          handlePrevHunk();
                        }}
                        title={
                          hunkCount > 0
                            ? `上一处变更 (${activeHunk || 1}/${hunkCount})`
                            : "暂无变更"
                        }
                        className="crysto-jump-btn flex h-[24px] w-[26px] items-center justify-center rounded-[5px] cursor-pointer"
                      >
                        <ChevronUp
                          className="h-[14px] w-[14px]"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        aria-label="下一处变更"
                        aria-disabled={hunkCount <= 0}
                        onClick={() => {
                          if (hunkCount <= 0) return;
                          handleNextHunk();
                        }}
                        title={
                          hunkCount > 0
                            ? `下一处变更 (${activeHunk || 1}/${hunkCount})`
                            : "暂无变更"
                        }
                        className="crysto-jump-btn flex h-[24px] w-[26px] items-center justify-center rounded-[5px] cursor-pointer"
                      >
                        <ChevronDown
                          className="h-[14px] w-[14px]"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Bottom Mode Bar (76px, centered Mode Segmented pill, consistent across all 3 modes) */}
          <div
            className="flex h-[76px] shrink-0 items-center justify-center px-[18px] overflow-hidden"
            style={{ backgroundColor: "var(--bg-app)" }}
          >
            {modeSegmentedPill}
          </div>

          {/* Bottom IDE Status Bar (32px, bg-panel, exact Crysto 2.0 spec) */}
          <footer
            className="@container flex h-[32px] shrink-0 items-center justify-between gap-[10px] border-t px-[18px] text-[11px] whitespace-nowrap overflow-hidden select-none"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-tertiary)",
            }}
          >
            <div className="flex items-center gap-[8px] min-w-0 overflow-hidden">
              <span className="flex shrink-0 items-center gap-[4px] font-mono">
                <GitBranch
                  className="h-[9px] w-[9px] shrink-0"
                  style={{ color: "var(--text-tertiary)" }}
                />
                <span style={{ color: "var(--text-secondary)" }}>
                  {gitStatus?.isRepo ? gitStatus.branch || "main" : "no-git"}
                </span>
                {(pendingChanges.length > 0 ||
                  (gitStatus?.dirtyCount ?? 0) > 0) && (
                  <span
                    className="rounded-full px-[5px] font-mono text-[10px] font-medium"
                    style={{
                      backgroundColor: "var(--warn-soft)",
                      color: "var(--warn-muted)",
                    }}
                  >
                    {pendingChanges.length > 0
                      ? pendingChanges.length
                      : gitStatus?.dirtyCount}
                  </span>
                )}
              </span>
              <span
                className="shrink-0 font-mono text-[11px]"
                style={{ color: "var(--border-strong)" }}
              >
                |
              </span>
              <span className="truncate font-mono text-[11px]">
                {activeChange
                  ? `本文件 ${hunkCount} 处变更 · ${pendingChanges.length} 处待确认`
                  : pendingChanges.length > 0
                    ? `共 ${pendingChanges.length} 处待审阅变更`
                    : "工作区已同步"}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-[10px] whitespace-nowrap">
              <span className="hidden @[460px]:inline font-mono text-[11px]">
                UTF-8 · LF · Markdown
              </span>
              {gitStatus?.isRepo && autoGitCommit && (
                <span
                  className="flex shrink-0 items-center gap-[3px] rounded-[3px] px-[5px] py-[1px]"
                  style={{
                    backgroundColor: "var(--add-bg)",
                    color: "var(--add-text)",
                  }}
                >
                  <GitCommitHorizontal className="h-[8px] w-[8px] shrink-0" />
                  <span className="font-mono text-[11px]">自动快照已开启</span>
                </span>
              )}
            </div>
          </footer>
          </div>

          {rightSidebarOpen && (
            <>
              <ResizeHandle
                onResize={(dx) => {
                  const totalW =
                    reviewPaneRef.current?.getBoundingClientRect().width ?? 0;
                  setRightSidebarWidth((prev) =>
                    clampRightSidebarWidth(prev - dx, totalW)
                  );
                }}
                onResizeEnd={persistRightSidebarWidth}
                ariaLabel="调整审阅侧栏宽度"
              />
              <ReviewSidebar
                width={rightSidebarWidth}
                pendingChanges={pendingChanges}
                activeChange={activeChange}
                activeHunk={activeHunk}
                baseCommitShort={baseCommitShort}
                processing={processing}
                onSelectChange={setActiveChangeId}
                onJumpToHunk={(hunkIdx) => setActiveHunk(hunkIdx)}
                onAcceptChange={(id) => runAction(() => acceptChange(id))}
                onRejectChange={(id) => runAction(() => rejectChange(id))}
                onAcceptAll={() => runAction(acceptAllChanges)}
                onRejectAll={() => runAction(rejectAllChanges)}
              />
            </>
          )}
        </div>
      )}

      {/* Mode 2: Vault (Left = File Tabs + Formatting Bar + Note Preview + 76px Mode Bar + 32px Status Bar, Right = 338px Library Tree) */}
      {activeRightMode === "vault" && (
        <div
          key="mode-vault"
          className="crysto-view-enter flex flex-1 min-h-0 overflow-hidden"
        >
          {/* Left: Note Preview / Editor */}
          <div
            className="flex flex-1 flex-col min-w-0 h-full overflow-hidden"
            style={{ backgroundColor: "var(--bg-app)" }}
          >
            {/* Vault File Tabs (52px, bg-input, pill tabs r=16, exact Crysto 2.0 ijNt7) */}
            {openNoteTabs.length > 0 && (
              <div
                className="flex h-[52px] shrink-0 items-center gap-[6px] border-b px-[18px] select-none overflow-x-auto"
                style={{
                  backgroundColor: "var(--bg-input)",
                  borderColor: "var(--border-default)",
                }}
              >
                {openNoteTabs.map((tabPath) => {
                  const isActive = tabPath === selectedNotePath;
                  return (
                    <div
                      key={tabPath}
                      onClick={() => openNote(tabPath)}
                      className="group flex h-[32px] shrink-0 items-center gap-[6px] rounded-[16px] border px-[11px] cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isActive
                          ? "var(--bg-surface)"
                          : "transparent",
                        borderColor: isActive
                          ? "var(--border-default)"
                          : "transparent",
                        color: isActive
                          ? "var(--text-primary)"
                          : "var(--text-tertiary)",
                      }}
                    >
                      <FileText
                        className="h-[13px] w-[13px] shrink-0"
                        style={{
                          color: isActive
                            ? "var(--accent)"
                            : "var(--text-tertiary)",
                        }}
                      />
                      <span
                        className={`max-w-[190px] truncate text-[12px] ${
                          isActive ? "font-medium" : "font-normal"
                        }`}
                      >
                        {tabPath}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCloseNoteTab(tabPath);
                        }}
                        aria-label={`关闭标签 ${tabPath}`}
                        className={`rounded p-0.5 cursor-pointer transition-opacity ${
                          isActive
                            ? "opacity-75 hover:opacity-100"
                            : "opacity-0 group-hover:opacity-65 hover:!opacity-100"
                        }`}
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        <X className="h-[10px] w-[10px]" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {selectedNotePath && noteMeta ? (
              <>
                {/* Breadcrumb Row + 笔记排版工具 + 更多操作 (62px, bg-app, exact ijNt7 + MTBsF) */}
                <div
                  className="flex h-[62px] shrink-0 items-center justify-between gap-[10px] border-b px-[22px] select-none"
                  style={{
                    backgroundColor: "var(--bg-app)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  {/* Breadcrumb */}
                  <div
                    className="flex items-center gap-[4px] font-mono text-[11px] min-w-0 truncate"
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

                  {/* 笔记排版工具 (Center formatting bar) */}
                  {vaultViewType === "preview" && (
                    <div className="flex items-center gap-[4px] shrink-0">
                      {/* 段落样式 dropdown */}
                      <div ref={headingMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setHeadingMenuOpen((v) => !v)}
                          className="flex h-[30px] items-center gap-[10px] rounded-[8px] px-[10px] text-[12px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            backgroundColor: "var(--bg-panel)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          <span>正文</span>
                          <ChevronDown className="h-[12px] w-[12px]" />
                        </button>
                        {headingMenuOpen && (
                          <div
                            className="absolute left-0 top-[36px] z-30 flex w-[132px] flex-col gap-[2px] rounded-[10px] border p-[5px]"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-default)",
                              boxShadow: "var(--shadow-popover)",
                            }}
                          >
                            {[
                              {
                                label: "正文",
                                run: () =>
                                  vaultEditorRef.current
                                    ?.chain()
                                    .focus()
                                    .setParagraph()
                                    .run(),
                              },
                              {
                                label: "一级标题 H1",
                                run: () =>
                                  vaultEditorRef.current
                                    ?.chain()
                                    .focus()
                                    .toggleHeading({ level: 1 })
                                    .run(),
                              },
                              {
                                label: "二级标题 H2",
                                run: () =>
                                  vaultEditorRef.current
                                    ?.chain()
                                    .focus()
                                    .toggleHeading({ level: 2 })
                                    .run(),
                              },
                              {
                                label: "三级标题 H3",
                                run: () =>
                                  vaultEditorRef.current
                                    ?.chain()
                                    .focus()
                                    .toggleHeading({ level: 3 })
                                    .run(),
                              },
                            ].map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => {
                                  opt.run();
                                  setHeadingMenuOpen(false);
                                }}
                                className="flex h-[30px] w-full items-center rounded-[6px] px-[10px] text-left text-[12px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        title="加粗"
                        aria-label="加粗"
                        onClick={() =>
                          vaultEditorRef.current
                            ?.chain()
                            .focus()
                            .toggleBold()
                            .run()
                        }
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Bold className="h-[15px] w-[15px]" />
                      </button>
                      <button
                        type="button"
                        title="斜体"
                        aria-label="斜体"
                        onClick={() =>
                          vaultEditorRef.current
                            ?.chain()
                            .focus()
                            .toggleItalic()
                            .run()
                        }
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Italic className="h-[15px] w-[15px]" />
                      </button>
                      <button
                        type="button"
                        title="行内代码"
                        aria-label="行内代码"
                        onClick={() =>
                          vaultEditorRef.current
                            ?.chain()
                            .focus()
                            .toggleCode()
                            .run()
                        }
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Code className="h-[15px] w-[15px]" />
                      </button>
                      <button
                        type="button"
                        title="插入链接"
                        aria-label="插入链接"
                        onClick={handleInsertLink}
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <Link className="h-[15px] w-[15px]" />
                      </button>
                      <button
                        type="button"
                        title="无序列表"
                        aria-label="无序列表"
                        onClick={() =>
                          vaultEditorRef.current
                            ?.chain()
                            .focus()
                            .toggleBulletList()
                            .run()
                        }
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <List className="h-[15px] w-[15px]" />
                      </button>
                      <button
                        type="button"
                        title="任务列表"
                        aria-label="任务列表"
                        onClick={() =>
                          vaultEditorRef.current
                            ?.chain()
                            .focus()
                            .toggleTaskList()
                            .run()
                        }
                        className="flex h-[30px] w-[29px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <ListTodo className="h-[15px] w-[15px]" />
                      </button>
                    </div>
                  )}

                  {/* Right: Dirty Save + 更多操作 (32x32 button opening 204px menu, exact MTBsF) */}
                  <div className="flex items-center gap-[6px] shrink-0">
                    {selectedNoteDirty && (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => runAction(saveSelectedNote)}
                        className="flex h-[30px] items-center gap-[4px] rounded-[8px] px-[10px] text-[11px] font-medium text-white cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: "var(--accent)" }}
                      >
                        <Save className="h-[11px] w-[11px]" />
                        <span>保存</span>
                      </button>
                    )}

                    <div ref={moreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setMoreMenuOpen((v) => !v)}
                        aria-label="更多操作"
                        aria-expanded={moreMenuOpen}
                        title="更多操作"
                        className="flex h-[32px] w-[32px] items-center justify-center rounded-[9px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: moreMenuOpen
                            ? "var(--accent-soft)"
                            : "transparent",
                          color: moreMenuOpen
                            ? "var(--accent-text)"
                            : "var(--text-secondary)",
                        }}
                      >
                        <MoreHorizontal className="h-[18px] w-[18px]" />
                      </button>

                      {moreMenuOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 top-[38px] z-30 flex w-[204px] flex-col gap-[2px] rounded-[12px] border p-[6px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-default)",
                            boxShadow: "var(--shadow-popover)",
                          }}
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              toggleFavoriteNote(selectedNotePath);
                              setMoreMenuOpen(false);
                            }}
                            className="flex h-[34px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <Star
                              className={`h-[15px] w-[15px] shrink-0 ${
                                isFav ? "fill-current" : ""
                              }`}
                              style={{
                                color: isFav
                                  ? "var(--mark-warn)"
                                  : "var(--text-tertiary)",
                              }}
                            />
                            <span>{isFav ? "取消收藏" : "添加到收藏"}</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={handleCopyNoteLink}
                            className="flex h-[34px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <Link
                              className="h-[15px] w-[15px] shrink-0"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                            <span>复制笔记链接</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setVaultViewType((v) =>
                                v === "preview" ? "edit" : "preview"
                              );
                              setMoreMenuOpen(false);
                            }}
                            className="flex h-[34px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {vaultViewType === "preview" ? (
                              <>
                                <Code
                                  className="h-[15px] w-[15px] shrink-0"
                                  style={{ color: "var(--text-tertiary)" }}
                                />
                                <span>编辑 Markdown 源码</span>
                              </>
                            ) : (
                              <>
                                <Eye
                                  className="h-[15px] w-[15px] shrink-0"
                                  style={{ color: "var(--text-tertiary)" }}
                                />
                                <span>返回预览排版</span>
                              </>
                            )}
                          </button>

                          <div
                            className="my-[2px] h-[1px] w-full"
                            style={{ backgroundColor: "var(--border-subtle)" }}
                          />

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              refreshGit(selectedNotePath);
                              setActiveRightMode("history");
                              setMoreMenuOpen(false);
                            }}
                            className="flex h-[34px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <History
                              className="h-[15px] w-[15px] shrink-0"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                            <span>查看历史版本</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={handleExportMarkdown}
                            className="flex h-[34px] w-full items-center gap-[10px] rounded-[8px] px-[10px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <Download
                              className="h-[15px] w-[15px] shrink-0"
                              style={{ color: "var(--text-tertiary)" }}
                            />
                            <span>导出 Markdown</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Preview Header (borderless, p=20 36 0 36, gap=10, exact ijNt7) */}
                <div className="flex flex-col gap-[10px] px-[36px] pt-[20px] shrink-0">
                  <h2
                    className="m-0 text-[25px] font-semibold leading-snug tracking-[-0.2px] truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {noteMeta.title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-[8px]">
                    <span
                      className="font-mono text-[11px]"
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
                            className="rounded-[4px] border px-[6px] py-[1px] font-mono text-[8.5px]"
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--text-tertiary)",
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
                      onEditorReady={(ed) => {
                        vaultEditorRef.current = ed;
                      }}
                    />
                  ) : (
                    <MonacoEditorView
                      value={selectedNoteContent}
                      onChange={setSelectedNoteContent}
                    />
                  )}
                </div>

                {/* Backlinks Footer (p=16 36, border-top, vertical rows) */}
                <div
                  className="flex flex-col gap-[10px] border-t px-[36px] py-[16px] shrink-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div
                    className="flex items-center gap-[5px] text-[11px] font-semibold"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <Link2 className="h-[9px] w-[9px]" />
                    <span>被引用 {backlinks.length} 次</span>
                  </div>
                  {backlinks.length > 0 && (
                    <div className="flex flex-col">
                      {backlinks.map((bp) => {
                        const parts = bp.split("/");
                        const file = parts.pop() || bp;
                        const folder =
                          parts.length > 0 ? `${parts.join("/")}/` : "";
                        return (
                          <button
                            key={bp}
                            type="button"
                            onClick={() => openNote(bp)}
                            className="flex items-center gap-[5px] py-[2px] text-left text-[11px] font-mono cursor-pointer hover:underline"
                          >
                            <FileText
                              className="h-[9px] w-[9px] shrink-0"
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
                <span>从右侧笔记目录选择一篇 Markdown 笔记进行阅读或编辑</span>
              </div>
            )}

            {/* Bottom Mode Bar (76px, centered Mode Segmented pill) */}
            <div
              className="flex h-[76px] shrink-0 items-center justify-center px-[18px] overflow-hidden"
              style={{ backgroundColor: "var(--bg-app)" }}
            >
              {modeSegmentedPill}
            </div>

            {/* Bottom 32px 笔记预览状态栏 (aligned with right Library Tree 32px footer, exact ijNt7) */}
            <footer
              className="flex h-[32px] shrink-0 items-center justify-between gap-[10px] border-t px-[18px] font-mono text-[11px] whitespace-nowrap overflow-hidden select-none"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-tertiary)",
              }}
            >
              <div className="flex items-center gap-[4px] min-w-0">
                <FileText className="h-[10px] w-[10px] shrink-0" />
                <span className="truncate">
                  {selectedNotePath || "未选择笔记"}
                </span>
              </div>
              <span className="shrink-0">Markdown</span>
            </footer>
          </div>

          {rightSidebarOpen && (
            <>
              <ResizeHandle
                onResize={(dx) => {
                  const totalW =
                    reviewPaneRef.current?.getBoundingClientRect().width ?? 0;
                  setRightSidebarWidth((prev) =>
                    clampRightSidebarWidth(prev - dx, totalW)
                  );
                }}
                onResizeEnd={persistRightSidebarWidth}
                ariaLabel="调整笔记库目录树宽度"
              />

              {/* Right: Resizable Library Tree (338px, bg-rail) */}
              <VaultExplorer width={rightSidebarWidth} />
            </>
          )}
        </div>
      )}

      {/* Mode 3: Git History & Rollback */}
      {activeRightMode === "history" && (
        <div
          key="mode-history"
          className="crysto-view-enter flex flex-1 min-h-0 overflow-hidden"
        >
          <GitHistoryView
            modeSwitcher={modeSegmentedPill}
            sidebarOpen={rightSidebarOpen}
          />
        </div>
      )}
    </div>
  );
}
