import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  FileText,
  GitBranch,
  GitCommitHorizontal,
  History,
  RotateCcw,
} from "lucide-react";
import {
  clampRightSidebarWidth,
  useVaultStore,
} from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import type { GitCommitInfo } from "../../types/vault";
import { RenderedMarkdownDiff } from "./RenderedMarkdownDiff";
import { ResizeHandle } from "../ui/ResizeHandle";
import { ScrollArea } from "../ui/ScrollArea";

type DiffCompareMode = "commit_delta" | "vs_current";

function formatDayGroupLabel(dateStr: string): {
  key: string;
  label: string;
} {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return { key: "other", label: dateStr || "更早" };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round(
    (today.getTime() - target.getTime()) / (24 * 60 * 60 * 1000)
  );
  const md = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  if (diffDays === 0) return { key, label: `今天 · ${md}` };
  if (diffDays === 1) return { key, label: `昨天 · ${md}` };
  return { key, label: md };
}

function formatCommitTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getFileBadgeTokens(status: string) {
  const letter = status.trim().toUpperCase().slice(0, 1) || "M";
  if (letter === "A") {
    return { letter: "A", bg: "var(--add-bg)", fg: "var(--add-text)" };
  }
  if (letter === "D") {
    return { letter: "D", bg: "var(--del-bg)", fg: "var(--del-text)" };
  }
  return { letter: "M", bg: "var(--mod-bg)", fg: "var(--mod-text)" };
}

export function GitHistoryView({
  modeSwitcher,
  sidebarOpen = true,
}: {
  modeSwitcher?: ReactNode;
  sidebarOpen?: boolean;
} = {}) {
  const vaultPath = useSettingsStore((s) => s.settings.vaultPath);
  const {
    gitStatus,
    gitCommits,
    gitFilterPath,
    selectedNotePath,
    rightSidebarWidth,
    setRightSidebarWidth,
    persistRightSidebarWidth,
    refreshGit,
    initGitRepo,
    createManualSnapshot,
    restoreFileFromCommit,
    restoreVaultFromCommit,
  } = useVaultStore();

  const [selectedCommit, setSelectedCommit] = useState<GitCommitInfo | null>(
    null
  );
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [compareMode, setCompareMode] =
    useState<DiffCompareMode>("commit_delta");
  const [leftContent, setLeftContent] = useState("");
  const [rightContent, setRightContent] = useState("");
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [collapsedDays, setCollapsedDays] = useState<Record<string, boolean>>(
    {}
  );

  const [snapshotMsg, setSnapshotMsg] = useState("");
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { type: "file"; commit: GitCommitInfo; path: string }
    | { type: "vault"; commit: GitCommitInfo }
  >(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    refreshGit(gitFilterPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultPath]);

  useEffect(() => {
    if (gitCommits.length === 0) {
      setSelectedCommit(null);
      setSelectedFile(null);
      return;
    }
    const stillExists =
      selectedCommit && gitCommits.some((c) => c.hash === selectedCommit.hash);
    if (!stillExists) {
      const first = gitCommits[0];
      setSelectedCommit(first);
      setSelectedFile(first.files[0]?.path ?? null);
    }
  }, [gitCommits, selectedCommit]);

  useEffect(() => {
    if (!vaultPath || !selectedCommit || !selectedFile) {
      setLeftContent("");
      setRightContent("");
      return;
    }
    let cancelled = false;
    setLoadingDiff(true);

    (async () => {
      try {
        const atCommit =
          (await tauriApi.gitGetFileAtCommit(
            vaultPath,
            selectedCommit.hash,
            selectedFile
          )) ?? "";

        if (compareMode === "commit_delta") {
          const atParent =
            (await tauriApi.gitGetFileAtCommit(
              vaultPath,
              `${selectedCommit.hash}^`,
              selectedFile
            )) ?? "";
          if (!cancelled) {
            setLeftContent(atParent);
            setRightContent(atCommit);
          }
        } else {
          let currentDisk = "";
          try {
            currentDisk = await tauriApi.readNote(vaultPath, selectedFile);
          } catch {
            currentDisk = "";
          }
          if (!cancelled) {
            setLeftContent(atCommit);
            setRightContent(currentDisk);
          }
        }
      } finally {
        if (!cancelled) setLoadingDiff(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [vaultPath, selectedCommit, selectedFile, compareMode]);

  const groupedCommits = useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      commits: GitCommitInfo[];
    }> = [];
    const map = new Map<string, (typeof groups)[number]>();
    for (const c of gitCommits) {
      const { key, label } = formatDayGroupLabel(c.date);
      let g = map.get(key);
      if (!g) {
        g = { key, label, commits: [] };
        map.set(key, g);
        groups.push(g);
      }
      g.commits.push(c);
    }
    return groups;
  }, [gitCommits]);

  const parentCommitShort = useMemo(() => {
    if (!selectedCommit) return null;
    const idx = gitCommits.findIndex((c) => c.hash === selectedCommit.hash);
    if (idx >= 0 && idx + 1 < gitCommits.length) {
      return gitCommits[idx + 1].shortHash;
    }
    return "初始";
  }, [gitCommits, selectedCommit]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleManualSnapshot = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const hash = await createManualSnapshot(
        snapshotMsg.trim() || "chore: manual vault snapshot"
      );
      setSnapshotMsg("");
      if (hash) {
        showToast(`已创建快照提交 ${hash}`);
      } else {
        showToast("当前工作区没有未提交的变更");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.type === "file") {
        await restoreFileFromCommit(
          confirmAction.commit.hash,
          confirmAction.path
        );
        showToast(
          `已将 ${confirmAction.path} 无损回档至 ${confirmAction.commit.shortHash}`
        );
      } else {
        await restoreVaultFromCommit(confirmAction.commit.hash);
        showToast(
          `已将整个笔记库无损回档至快照 ${confirmAction.commit.shortHash}`
        );
      }
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  if (!vaultPath) {
    return (
      <div
        className="relative flex flex-1 flex-col items-center justify-center p-6 pb-[88px] text-xs"
        style={{ color: "var(--text-tertiary)" }}
      >
        <span>请先在左侧笔记库选择器或设置中选择本地 Markdown 笔记库文件夹。</span>
        {modeSwitcher && (
          <div className="pointer-events-auto absolute bottom-[18px] left-1/2 -translate-x-1/2 z-20">
            {modeSwitcher}
          </div>
        )}
      </div>
    );
  }

  if (gitStatus && !gitStatus.gitAvailable) {
    return (
      <div
        className="relative flex flex-1 flex-col items-center justify-center gap-2 p-6 pb-[88px] text-xs text-center"
        style={{ color: "var(--del-text)" }}
      >
        <p>未检测到系统 Git 命令，请安装 Git 并重启 Crysto 以启用版本回档功能。</p>
        {modeSwitcher && (
          <div className="pointer-events-auto absolute bottom-[18px] left-1/2 -translate-x-1/2 z-20">
            {modeSwitcher}
          </div>
        )}
      </div>
    );
  }

  if (gitStatus && !gitStatus.isRepo) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center gap-3 p-6 pb-[88px] text-center">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl border"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent-line)",
            color: "var(--accent-text)",
          }}
        >
          <GitBranch className="h-5 w-5" />
        </div>
        <div className="text-[13px] font-semibold">
          当前笔记库尚未启用 Git 版本控制
        </div>
        <p
          className="max-w-sm text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          初始化 Git 仓库后，每次审阅接受变更都会自动创建带摘要的历史快照，支持随时对比历史 Diff 并一键无损回档单个文件或整个笔记库。
        </p>
        <button
          type="button"
          onClick={() => initGitRepo()}
          className="flex items-center gap-1.5 rounded-[9px] px-4 py-2 text-xs font-medium text-white cursor-pointer"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>立即初始化 Git 仓库</span>
        </button>
        {modeSwitcher && (
          <div className="pointer-events-auto absolute bottom-[18px] left-1/2 -translate-x-1/2 z-20">
            {modeSwitcher}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left column: File Tabs (52px) + Compare Bar (62px) + Rendered Diff + Confirm Strip + Mode Bar (76px) + History Actions Status Bar (32px) */}
      <div
        className="flex flex-1 flex-col min-w-0 h-full overflow-hidden"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        {toast && (
          <div
            className="flex items-center gap-2 border-b px-4 py-1.5 text-[11px]"
            style={{
              backgroundColor: "var(--add-bg)",
              borderColor: "var(--add-line)",
              color: "var(--add-text)",
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{toast}</span>
          </div>
        )}

        {/* File Tabs (52px, bg-input, pill tabs r=16, exact QU51k spec) */}
        {selectedCommit && selectedCommit.files.length > 0 && (
          <div
            className="flex h-[52px] shrink-0 items-center gap-[6px] border-b px-[18px] select-none overflow-x-auto"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-default)",
            }}
          >
            {selectedCommit.files.map((f) => {
              const isActive = selectedFile === f.path;
              const badge = getFileBadgeTokens(f.status);
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => setSelectedFile(f.path)}
                  className="flex h-[32px] shrink-0 items-center gap-[6px] rounded-[16px] border px-[11px] cursor-pointer transition-colors"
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
                    className="flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-[3px] font-mono text-[8.5px] font-semibold"
                    style={{ backgroundColor: badge.bg, color: badge.fg }}
                  >
                    {badge.letter}
                  </span>
                  <span
                    className={`max-w-[190px] truncate text-[12px] ${
                      isActive ? "font-medium" : "font-normal"
                    }`}
                  >
                    {f.path}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Compare Bar (62px, bg-app, exact QU51k spec) */}
        {selectedCommit && (
          <div
            className="flex h-[62px] shrink-0 items-center justify-between gap-[10px] border-b px-[22px] select-none"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {/* Left: Compare Range */}
            <div className="flex items-center gap-[4px] font-mono text-[11px] min-w-0 truncate">
              <span style={{ color: "var(--text-tertiary)" }}>
                {compareMode === "commit_delta"
                  ? parentCommitShort
                  : selectedCommit.shortHash}
              </span>
              <ArrowRight
                className="h-[9px] w-[9px] shrink-0"
                style={{ color: "var(--text-tertiary)" }}
              />
              <span style={{ color: "var(--accent-text)" }}>
                {compareMode === "commit_delta"
                  ? selectedCommit.shortHash
                  : "当前磁盘"}
              </span>
              <span
                className="truncate"
                style={{ color: "var(--text-tertiary)" }}
              >
                · {selectedCommit.author} ·{" "}
                {formatCommitTime(selectedCommit.date)}
              </span>
            </div>

            {/* Center: Compare Toggle (--rail pill track) */}
            <div
              className="flex items-center gap-[1px] rounded-[10px] p-[3px] shrink-0"
              style={{ backgroundColor: "var(--rail)" }}
            >
              <button
                type="button"
                aria-pressed={compareMode === "commit_delta"}
                onClick={() => setCompareMode("commit_delta")}
                className={`crysto-toolbar-toggle flex h-[26px] items-center rounded-[8px] px-[10px] text-[11px] cursor-pointer ${
                  compareMode === "commit_delta" ? "font-medium" : "font-normal"
                }`}
              >
                本次提交变化
              </button>
              <button
                type="button"
                aria-pressed={compareMode === "vs_current"}
                onClick={() => setCompareMode("vs_current")}
                className={`crysto-toolbar-toggle flex h-[26px] items-center rounded-[8px] px-[10px] text-[11px] cursor-pointer ${
                  compareMode === "vs_current" ? "font-medium" : "font-normal"
                }`}
              >
                对比当前磁盘
              </button>
            </div>

            {/* Right: Diff Legend */}
            <div className="flex items-center gap-[10px] shrink-0">
              <div className="flex items-center gap-[4px]">
                <span
                  className="h-[8px] w-[8px] rounded-[2px] border"
                  style={{
                    backgroundColor: "var(--del-bg)",
                    borderColor: "var(--mark-del)",
                  }}
                />
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  删除
                </span>
              </div>
              <div className="flex items-center gap-[4px]">
                <span
                  className="h-[8px] w-[8px] rounded-[2px] border"
                  style={{
                    backgroundColor: "var(--add-bg)",
                    borderColor: "var(--mark-add)",
                  }}
                />
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  新增
                </span>
              </div>
            </div>
          </div>
        )}

        {/* History Diff (Rendered Markdown block diff, exact QU51k spec) */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {!selectedCommit ? (
            <div
              className="flex h-full items-center justify-center text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              暂无 Git 提交记录
            </div>
          ) : !selectedFile ? (
            <div
              className="flex h-full items-center justify-center text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              该提交未包含 Markdown 文件变更
            </div>
          ) : loadingDiff ? (
            <div
              className="flex h-full items-center justify-center text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              正在加载历史差异…
            </div>
          ) : (
            <RenderedMarkdownDiff
              original={leftContent}
              modified={rightContent}
              mode="review"
              sideBySide={false}
              activeHunk={0}
            />
          )}
        </div>

        {/* Rollback Confirm Strip (exact QU51k spec) */}
        {confirmAction && (
          <div
            className="flex items-center justify-between gap-[10px] border-t px-[16px] py-[14px] shrink-0"
            style={{
              backgroundColor: "var(--warn-soft)",
              borderColor: "var(--warn-line)",
            }}
          >
            <div className="flex items-center gap-[10px] min-w-0">
              <AlertTriangle
                className="h-[12px] w-[12px] shrink-0"
                style={{ color: "var(--warn-text)" }}
              />
              <div className="flex flex-col gap-[2px] min-w-0">
                <span
                  className="text-[11px] font-semibold"
                  style={{ color: "var(--warn-text)" }}
                >
                  {confirmAction.type === "file"
                    ? `确认将「${confirmAction.path}」回档至快照 ${confirmAction.commit.shortHash}`
                    : `整库回档至快照 ${confirmAction.commit.shortHash}`}
                </span>
                <span
                  className="text-[11px] leading-[1.4]"
                  style={{ color: "var(--warn-text)" }}
                >
                  当前未提交改动会先无损存档，并生成新的回档提交，可随时再切回。
                </span>
              </div>
            </div>
            <div className="flex items-center gap-[4px] shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-[4px] border px-[7px] py-[3px] text-[11px] cursor-pointer"
                style={{
                  borderColor: "var(--warn-line)",
                  color: "var(--warn-text)",
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRestore}
                className="flex items-center gap-[3px] rounded-[4px] px-[7px] py-[3px] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: "var(--mark-warn)",
                  color: "#1A1508",
                }}
              >
                <RotateCcw className="h-[9px] w-[9px]" />
                <span>{busy ? "回档中…" : "确认回档"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Bottom Mode Bar (76px, centered Mode Segmented pill, exact QU51k spec) */}
        {modeSwitcher && (
          <div
            className="flex h-[76px] shrink-0 items-center justify-center px-[18px] overflow-hidden"
            style={{ backgroundColor: "var(--bg-app)" }}
          >
            {modeSwitcher}
          </div>
        )}

        {/* Bottom 32px History Actions Status Bar (aligned with right 32px branch bar, exact QU51k spec) */}
        <footer
          className="flex h-[32px] shrink-0 items-center justify-between gap-[10px] border-t px-[18px] whitespace-nowrap overflow-hidden select-none"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div
            className="flex items-center gap-[4px] font-mono text-[11px] min-w-0"
            style={{ color: "var(--text-tertiary)" }}
          >
            <FileText className="h-[10px] w-[10px] shrink-0" />
            <span className="truncate">
              {selectedFile || "未选择文件"}
            </span>
          </div>

          {selectedCommit && (
            <div className="flex items-center gap-[10px] shrink-0">
              {selectedFile && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmAction({
                      type: "file",
                      commit: selectedCommit,
                      path: selectedFile,
                    })
                  }
                  className="flex h-[20px] items-center gap-[3px] rounded-[3px] px-[5px] py-[1px] font-mono text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <RotateCcw className="h-[10px] w-[10px]" />
                  <span>回档此文件</span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setConfirmAction({
                    type: "vault",
                    commit: selectedCommit,
                  })
                }
                className="flex h-[20px] items-center gap-[3px] rounded-[3px] px-[5px] py-[1px] font-mono text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--warn-soft)",
                  color: "var(--warn-text)",
                }}
              >
                <RotateCcw className="h-[10px] w-[10px]" />
                <span>整库回档</span>
              </button>
            </div>
          )}
        </footer>
      </div>

      {sidebarOpen && (
        <>
          {/* Resizable hairline between History Detail (left) & Commit Column (right) */}
          <ResizeHandle
            onResize={(dx) => {
              const totalW =
                containerRef.current?.getBoundingClientRect().width ?? 0;
              setRightSidebarWidth((prev) =>
                clampRightSidebarWidth(prev - dx, totalW)
              );
            }}
            onResizeEnd={persistRightSidebarWidth}
            ariaLabel="调整 Git 提交时间线宽度"
          />

          {/* Right column: Commit Column (338px, bg-rail, exact QU51k spec) */}
          <aside
        className="flex shrink-0 flex-col h-full overflow-hidden border-l select-none"
        style={{
          width: `${rightSidebarWidth}px`,
          backgroundColor: "var(--rail)",
          borderLeftColor: "var(--border-subtle)",
        }}
      >
        {/* Manual Snapshot Strip (p=10 12, single 32px input + 32px button row) */}
        <div
          className="flex items-center gap-[6px] border-b px-[12px] py-[10px] shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div
            className="flex h-[32px] flex-1 min-w-0 items-center gap-[6px] rounded-[6px] border px-[9px]"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-default)",
            }}
          >
            <Camera
              className="h-[13px] w-[13px] shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <input
              type="text"
              value={snapshotMsg}
              onChange={(e) => setSnapshotMsg(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleManualSnapshot();
                }
              }}
              placeholder="输入存档备注…"
              className="flex-1 min-w-0 bg-transparent text-[12px] outline-none"
              style={{ color: "var(--text-primary)" }}
            />
            <span
              className="rounded-[4px] border px-[5px] py-[1px] font-mono text-[8.5px] shrink-0"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-tertiary)",
              }}
            >
              ⌘⏎
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleManualSnapshot}
            className="flex h-[32px] shrink-0 items-center gap-[4px] rounded-[7px] px-[11px] text-[11px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-95 disabled:opacity-50"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Camera className="h-[10px] w-[10px]" />
            <span>存档</span>
          </button>
        </div>

        {/* History Filter (p=12 16, gap=3, rounded-full pills) */}
        <div className="flex items-center gap-[3px] px-[16px] py-[12px] shrink-0">
          <button
            type="button"
            onClick={() => refreshGit(null)}
            className={`flex h-[22px] items-center rounded-full border px-[8px] text-[11px] cursor-pointer transition-colors ${
              !gitFilterPath ? "font-medium" : "font-normal"
            }`}
            style={{
              backgroundColor: !gitFilterPath
                ? "var(--bg-elevated)"
                : "transparent",
              borderColor: !gitFilterPath
                ? "var(--border-default)"
                : "transparent",
              color: !gitFilterPath
                ? "var(--text-primary)"
                : "var(--text-tertiary)",
            }}
          >
            整库历史
          </button>
          <button
            type="button"
            disabled={!selectedNotePath}
            onClick={() => selectedNotePath && refreshGit(selectedNotePath)}
            className={`flex h-[22px] items-center rounded-full border px-[8px] text-[11px] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              gitFilterPath ? "font-medium" : "font-normal"
            }`}
            style={{
              backgroundColor: gitFilterPath
                ? "var(--bg-elevated)"
                : "transparent",
              borderColor: gitFilterPath
                ? "var(--border-default)"
                : "transparent",
              color: gitFilterPath
                ? "var(--text-primary)"
                : "var(--text-tertiary)",
            }}
          >
            仅当前文件
          </button>
        </div>

        {/* Commit List (grouped by day, p=0 12, gap=4, exact QU51k spec) */}
        <ScrollArea
          className="flex-1"
          viewportClassName="px-[12px] pb-3 flex flex-col gap-[4px]"
        >
          {groupedCommits.length === 0 ? (
            <div
              className="px-2 py-8 text-center text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              暂无提交记录
            </div>
          ) : (
            groupedCommits.map((group) => {
              const isCollapsed = Boolean(collapsedDays[group.key]);
              return (
                <div key={group.key} className="flex flex-col gap-[4px]">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedDays((prev) => ({
                        ...prev,
                        [group.key]: !prev[group.key],
                      }))
                    }
                    className="flex h-[36px] w-full items-center gap-[6px] rounded-[8px] px-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <ChevronDown
                      className={`h-[12px] w-[12px] shrink-0 transition-transform ${
                        isCollapsed ? "-rotate-90" : ""
                      }`}
                      style={{ color: "var(--text-tertiary)" }}
                    />
                    <CalendarDays
                      className="h-[14px] w-[14px] shrink-0"
                      style={{ color: "var(--text-tertiary)" }}
                    />
                    <span
                      className="flex-1 truncate text-[13px] font-medium"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {group.label}
                    </span>
                    <span
                      className="text-[11px] shrink-0"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {group.commits.length}
                    </span>
                  </button>

                  {!isCollapsed &&
                    group.commits.map((commit) => {
                      const isSelected = selectedCommit?.hash === commit.hash;
                      const timeStr = formatCommitTime(commit.date);

                      if (isSelected) {
                        return (
                          <div
                            key={commit.hash}
                            className="flex flex-col gap-[10px] rounded-[10px] border py-[12px] pr-[8px] pl-[14px]"
                            style={{
                              backgroundColor: "var(--bg-app)",
                              borderColor: "var(--border-subtle)",
                            }}
                          >
                            <div className="flex items-start gap-[8px]">
                              <GitCommitHorizontal
                                className="mt-[2px] h-[15px] w-[15px] shrink-0"
                                style={{ color: "var(--accent)" }}
                              />
                              <span
                                className="flex-1 text-[12px] font-semibold leading-[1.55] break-words"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {commit.message}
                              </span>
                              <span
                                className="shrink-0 font-mono text-[11px]"
                                style={{ color: "var(--text-tertiary)" }}
                              >
                                {timeStr}
                              </span>
                            </div>

                            {commit.files.length > 0 && (
                              <div className="flex flex-col gap-[9px] pl-[23px] pb-[1px]">
                                {commit.files.map((f) => {
                                  const badge = getFileBadgeTokens(f.status);
                                  const isFileActive = selectedFile === f.path;
                                  return (
                                    <button
                                      key={f.path}
                                      type="button"
                                      onClick={() => setSelectedFile(f.path)}
                                      className="flex w-full items-center gap-[6px] text-left cursor-pointer hover:opacity-85"
                                    >
                                      <span
                                        className="flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[4px] font-mono text-[8px] font-semibold"
                                        style={{
                                          backgroundColor: badge.bg,
                                          color: badge.fg,
                                        }}
                                      >
                                        {badge.letter}
                                      </span>
                                      <span
                                        className={`flex-1 truncate text-[11.5px] ${
                                          isFileActive
                                            ? "font-medium"
                                            : "font-normal"
                                        }`}
                                        style={{
                                          color: isFileActive
                                            ? "var(--text-primary)"
                                            : "var(--text-secondary)",
                                        }}
                                      >
                                        {f.path}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <button
                          key={commit.hash}
                          type="button"
                          onClick={() => {
                            setSelectedCommit(commit);
                            setSelectedFile(commit.files[0]?.path ?? null);
                          }}
                          className="flex w-full items-center gap-[8px] rounded-[10px] py-[10px] pr-[8px] pl-[18px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        >
                          <History
                            className="h-[15px] w-[15px] shrink-0"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                          <span
                            className="flex-1 truncate text-[13px] leading-[1.55]"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {commit.message}
                          </span>
                          <span
                            className="shrink-0 font-mono text-[11px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {timeStr}
                          </span>
                        </button>
                      );
                    })}
                </div>
              );
            })
          )}
        </ScrollArea>

        {/* Bottom 32px Branch Status Bar (aligned with left 32px History Actions bar, exact QU51k) */}
        <div
          className="flex h-[32px] shrink-0 items-center gap-[4px] border-t px-[18px] font-mono text-[11px] select-none"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-tertiary)",
          }}
        >
          <GitBranch
            className="h-[10px] w-[10px] shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">
            {gitStatus?.branch || "main"} · {gitCommits.length} 次提交
          </span>
        </div>
      </aside>
        </>
      )}
    </div>
  );
}
