import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Columns2,
  FileText,
  GitBranch,
  GitCommitHorizontal,
  History,
  RefreshCw,
  RotateCcw,
  Rows2,
} from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import type { GitCommitInfo } from "../../types/vault";
import { MonacoDiffView } from "./MonacoDiffView";
import { ResizeHandle } from "../ui/ResizeHandle";
import { ScrollArea } from "../ui/ScrollArea";

const GIT_LIST_MIN = 210;
const GIT_LIST_MAX = 380;
const MIN_GIT_DIFF_PX = 320;
const GIT_LIST_STORAGE_KEY = "crysto:width-git-list";

type DiffCompareMode = "commit_delta" | "vs_current";

export function GitHistoryView() {
  const vaultPath = useSettingsStore((s) => s.settings.vaultPath);
  const {
    gitStatus,
    gitCommits,
    gitFilterPath,
    gitLoading,
    selectedNotePath,
    refreshGit,
    initGitRepo,
    createManualSnapshot,
    restoreFileFromCommit,
    restoreVaultFromCommit,
  } = useVaultStore();

  const [selectedCommit, setSelectedCommit] = useState<GitCommitInfo | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState<DiffCompareMode>("commit_delta");
  const [sideBySide, setSideBySide] = useState(true);
  const [leftContent, setLeftContent] = useState("");
  const [rightContent, setRightContent] = useState("");
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [snapshotMsg, setSnapshotMsg] = useState("");
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { type: "file"; commit: GitCommitInfo; path: string }
    | { type: "vault"; commit: GitCommitInfo }
  >(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [timelineWidth, setTimelineWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(GIT_LIST_STORAGE_KEY));
      if (saved >= GIT_LIST_MIN && saved <= GIT_LIST_MAX) return saved;
    } catch {
      // ignore
    }
    return 268;
  });

  const clampTimeline = useCallback((desired: number, totalWidth: number) => {
    const dynamicMax =
      totalWidth > 0
        ? Math.max(
            GIT_LIST_MIN,
            Math.min(GIT_LIST_MAX, totalWidth - MIN_GIT_DIFF_PX)
          )
        : GIT_LIST_MAX;
    return Math.min(dynamicMax, Math.max(GIT_LIST_MIN, desired));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        setTimelineWidth((prev) => clampTimeline(prev, w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clampTimeline]);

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

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleManualSnapshot = async () => {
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
        await restoreFileFromCommit(confirmAction.commit.hash, confirmAction.path);
        showToast(
          `已将 ${confirmAction.path} 无损回档至 ${confirmAction.commit.shortHash}`
        );
      } else {
        await restoreVaultFromCommit(confirmAction.commit.hash);
        showToast(`已将整个笔记库无损回档至快照 ${confirmAction.commit.shortHash}`);
      }
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  if (!vaultPath) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center p-6 text-xs"
        style={{ color: "var(--text-tertiary)" }}
      >
        请先在左侧底部或设置中选择本地 Markdown 笔记库文件夹。
      </div>
    );
  }

  if (gitStatus && !gitStatus.gitAvailable) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-xs text-center"
        style={{ color: "var(--del)" }}
      >
        <p>未检测到系统 Git 命令，请安装 Git 并重启 Crysto 以启用版本回档功能。</p>
      </div>
    );
  }

  if (gitStatus && !gitStatus.isRepo) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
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
        <div className="text-[13px] font-semibold">当前笔记库尚未启用 Git 版本控制</div>
        <p
          className="max-w-sm text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          初始化 Git 仓库后，每次审阅点击 Accept
          都会自动创建带摘要的历史快照，支持随时对比历史 Diff 并一键无损回档单个文件或整个笔记库。
        </p>
        <button
          type="button"
          onClick={() => initGitRepo()}
          className="flex items-center gap-1.5 rounded-[6px] px-4 py-2 text-xs font-medium text-white cursor-pointer"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>立即初始化 Git 仓库</span>
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left column: Resizable Commit timeline */}
      <div
        className="flex shrink-0 flex-col h-full overflow-hidden"
        style={{
          width: `${timelineWidth}px`,
          backgroundColor: "var(--bg-panel)",
        }}
      >
        <div
          className="flex flex-col gap-2 border-b p-2.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold flex items-center gap-1.5">
              <History
                className="h-3.5 w-3.5"
                style={{ color: "var(--accent-text)" }}
              />
              <span>提交时间线 ({gitCommits.length})</span>
            </span>
            <button
              type="button"
              onClick={() => refreshGit(gitFilterPath)}
              className="rounded p-1 cursor-pointer"
              style={{ color: "var(--text-tertiary)" }}
              title="刷新 Git 历史"
            >
              <RefreshCw
                className={`h-3 w-3 ${gitLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>

          <div className="flex gap-1">
            <input
              type="text"
              value={snapshotMsg}
              onChange={(e) => setSnapshotMsg(e.target.value)}
              placeholder="输入快照备注（可选）"
              className="flex-1 min-w-0 rounded-[5px] border px-2 py-1 text-[11px] outline-none"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleManualSnapshot}
              className="flex items-center gap-1 rounded-[5px] px-2 py-1 text-[11px] font-medium text-white shrink-0 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <Camera className="h-3 w-3" />
              <span>存档</span>
            </button>
          </div>

          {selectedNotePath && (
            <div
              className="flex gap-[2px] rounded-[6px] border p-[2px] text-[10.5px]"
              style={{
                backgroundColor: "var(--bg-app)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={() => refreshGit(null)}
                className="flex-1 rounded-[4px] py-0.5 cursor-pointer"
                style={{
                  backgroundColor: !gitFilterPath
                    ? "var(--bg-elevated)"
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
                onClick={() => refreshGit(selectedNotePath)}
                className="flex-1 rounded-[4px] py-0.5 truncate px-1 cursor-pointer"
                style={{
                  backgroundColor: gitFilterPath
                    ? "var(--bg-elevated)"
                    : "transparent",
                  color: gitFilterPath
                    ? "var(--text-primary)"
                    : "var(--text-tertiary)",
                }}
                title={selectedNotePath}
              >
                仅当前文件
              </button>
            </div>
          )}
        </div>

        {/* Commit cards */}
        <ScrollArea
          className="flex-1"
          viewportClassName="p-1.5 flex flex-col gap-1"
        >
          {gitCommits.map((commit) => {
            const isSelected = selectedCommit?.hash === commit.hash;
            return (
              <div
                key={commit.hash}
                onClick={() => {
                  setSelectedCommit(commit);
                  setSelectedFile(commit.files[0]?.path ?? null);
                  setConfirmAction(null);
                }}
                className="flex flex-col gap-1 rounded-[6px] border px-[9px] py-[8px] text-xs cursor-pointer transition-colors"
                style={{
                  backgroundColor: isSelected
                    ? "var(--bg-surface)"
                    : "transparent",
                  borderColor: isSelected
                    ? "var(--accent-line)"
                    : "transparent",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="flex items-center gap-1 font-mono text-[10.5px]"
                    style={{ color: "var(--accent-text)" }}
                  >
                    <GitCommitHorizontal className="h-3 w-3" />
                    {commit.shortHash}
                  </span>
                  <span
                    className="text-[9.5px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {new Date(commit.date).toLocaleString([], {
                      month: "2-digit",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <div
                  className="line-clamp-2 text-[11px] font-medium leading-snug"
                  style={{
                    color: isSelected
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  }}
                >
                  {commit.message}
                </div>

                {commit.files.length > 0 && (
                  <div className="flex flex-col gap-0.5 pt-0.5">
                    {commit.files.slice(0, 6).map((f) => {
                      const isFileActive =
                        isSelected && selectedFile === f.path;
                      const stBg =
                        f.status === "A"
                          ? "var(--add-bg)"
                          : f.status === "D"
                            ? "var(--del-bg)"
                            : "var(--mod-bg)";
                      const stFg =
                        f.status === "A"
                          ? "var(--add)"
                          : f.status === "D"
                            ? "var(--del)"
                            : "var(--mod)";
                      return (
                        <button
                          key={`${commit.hash}-${f.path}`}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCommit(commit);
                            setSelectedFile(f.path);
                            setConfirmAction(null);
                          }}
                          className="flex items-center gap-1.5 rounded-[4px] px-1.5 py-0.5 text-left text-[10.5px] cursor-pointer"
                          style={{
                            backgroundColor: isFileActive
                              ? "var(--accent-soft)"
                              : "transparent",
                            color: isFileActive
                              ? "var(--accent-text)"
                              : "var(--text-tertiary)",
                          }}
                        >
                          <span
                            className="flex h-[12px] w-[12px] items-center justify-center rounded-[2px] font-mono font-bold text-[8.5px]"
                            style={{ backgroundColor: stBg, color: stFg }}
                          >
                            {f.status}
                          </span>
                          <span className="truncate font-mono">{f.path}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </ScrollArea>
      </div>

      {/* Resizable hairline between Commit timeline & Diff detail */}
      <ResizeHandle
        onResize={(dx) => {
          const totalW = containerRef.current?.getBoundingClientRect().width ?? 0;
          setTimelineWidth((prev) => clampTimeline(prev + dx, totalW));
        }}
        onResizeEnd={() => {
          try {
            localStorage.setItem(GIT_LIST_STORAGE_KEY, String(timelineWidth));
          } catch {
            // ignore
          }
        }}
        ariaLabel="调整 Git 提交时间线宽度"
      />

      {/* Right column: Compare Bar + Diff + Confirm Strip + History Actions Bar */}
      <div
        className="flex flex-1 flex-col min-w-0 h-full overflow-hidden"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        {toast && (
          <div
            className="flex items-center gap-2 border-b px-3 py-1.5 text-[11px]"
            style={{
              backgroundColor: "var(--add-bg)",
              borderColor: "var(--add-line)",
              color: "var(--add)",
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{toast}</span>
          </div>
        )}

        {/* Compare Bar (34px, bg-panel) */}
        {selectedCommit && (
          <div
            className="flex h-[34px] shrink-0 items-center justify-between gap-2 border-b px-2.5 text-[11px]"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="flex items-center gap-2">
              <div
                className="flex items-center gap-[1px] rounded-[5px] border p-[1px]"
                style={{
                  backgroundColor: "var(--bg-app)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setCompareMode("commit_delta")}
                  className="h-5 rounded-[4px] px-[7px] text-[10.5px] cursor-pointer"
                  style={{
                    backgroundColor:
                      compareMode === "commit_delta"
                        ? "var(--bg-elevated)"
                        : "transparent",
                    color:
                      compareMode === "commit_delta"
                        ? "var(--text-primary)"
                        : "var(--text-tertiary)",
                  }}
                >
                  本次提交变化
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode("vs_current")}
                  className="h-5 rounded-[4px] px-[7px] text-[10.5px] cursor-pointer"
                  style={{
                    backgroundColor:
                      compareMode === "vs_current"
                        ? "var(--bg-elevated)"
                        : "transparent",
                    color:
                      compareMode === "vs_current"
                        ? "var(--text-primary)"
                        : "var(--text-tertiary)",
                  }}
                >
                  对比当前磁盘
                </button>
              </div>

              <div
                className="flex items-center gap-1 font-mono text-[9.5px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                <span>
                  {compareMode === "commit_delta"
                    ? `${selectedCommit.shortHash}^`
                    : selectedCommit.shortHash}
                </span>
                <ArrowRight className="h-2.5 w-2.5" />
                <span style={{ color: "var(--accent-text)" }}>
                  {compareMode === "commit_delta"
                    ? selectedCommit.shortHash
                    : "工作区"}
                </span>
                <span>· {selectedCommit.author}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSideBySide((v) => !v)}
              className="rounded-[5px] border p-1 cursor-pointer"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
              title={sideBySide ? "切换为行内 Diff" : "切换为并排 Diff"}
            >
              {sideBySide ? (
                <Rows2 className="h-3 w-3" />
              ) : (
                <Columns2 className="h-3 w-3" />
              )}
            </button>
          </div>
        )}

        {/* Diff Canvas */}
        <div className="flex-1 min-h-0 relative">
          {selectedCommit && selectedFile ? (
            loadingDiff ? (
              <div
                className="flex h-full items-center justify-center text-xs"
                style={{ color: "var(--text-tertiary)" }}
              >
                正在加载历史版本对比…
              </div>
            ) : (
              <MonacoDiffView
                original={leftContent}
                modified={rightContent}
                renderSideBySide={sideBySide}
                editable={false}
              />
            )
          ) : (
            <div
              className="flex h-full items-center justify-center text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              在左侧选择一条提交记录及文件即可查看历史 Diff 与回档
            </div>
          )}
        </div>

        {/* Amber Rollback Confirm Strip (exact Crysto.pen design) */}
        {confirmAction && (
          <div
            className="flex items-center justify-between gap-2 border-t px-2.5 py-2 shrink-0"
            style={{
              backgroundColor: "var(--warn-soft)",
              borderColor: "var(--warn-line)",
            }}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 mt-0.5"
                style={{ color: "var(--warn)" }}
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <span
                  className="text-[11px] font-medium"
                  style={{ color: "var(--warn)" }}
                >
                  {confirmAction.type === "file"
                    ? `确认将「${confirmAction.path}」回档至快照 ${confirmAction.commit.shortHash}`
                    : `确认将整个笔记库回档至快照 ${confirmAction.commit.shortHash}`}
                </span>
                <span
                  className="text-[10px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  当前未提交改动会先自动存档，并生成一条新的无损回档提交，历史记录不会丢失。
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-[4px] border px-2 py-1 text-[10.5px] cursor-pointer"
                style={{
                  borderColor: "var(--warn-line)",
                  color: "var(--warn)",
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRestore}
                className="rounded-[4px] px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: "var(--warn)",
                  color: "var(--text-inverse)",
                }}
              >
                {busy ? "回档中…" : "确认回档"}
              </button>
            </div>
          </div>
        )}

        {/* Bottom History Actions Bar (46px, bg-panel) */}
        {selectedCommit && (
          <div
            className="flex h-[46px] shrink-0 items-center justify-between border-t px-2.5"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div
              className="flex items-center gap-1.5 text-[10.5px] min-w-0"
              style={{ color: "var(--text-tertiary)" }}
            >
              <FileText className="h-3 w-3 shrink-0" />
              <span className="truncate font-mono">
                {selectedFile || "（未选择具体文件）"}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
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
                  className="flex items-center gap-1 rounded-[5px] border px-[9px] py-[5px] text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-primary)",
                  }}
                >
                  <RotateCcw className="h-3 w-3" />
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
                className="flex items-center gap-1 rounded-[5px] border px-[9px] py-[5px] text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: "var(--warn-soft)",
                  borderColor: "var(--warn-line)",
                  color: "var(--warn)",
                }}
              >
                <RotateCcw className="h-3 w-3" />
                <span>整库回档</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
