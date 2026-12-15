import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  GitCommitHorizontal,
  History,
  RotateCcw,
  Shield,
  Undo2,
} from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { tauriApi } from "../../services/tauriApi";
import type { GitCommitInfo } from "../../types/vault";
import { RenderedMarkdownDiff } from "./RenderedMarkdownDiff";
import { ScrollArea } from "../ui/ScrollArea";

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
  const md = `${date.getMonth() + 1}月${date.getDate()}日`;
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
    return { letter: "A", fg: "var(--add-text)" };
  }
  if (letter === "D") {
    return { letter: "D", fg: "var(--del-text)" };
  }
  return { letter: "M", fg: "var(--mod-text)" };
}

export function GitHistoryView() {
  const { settings, gitAdvanced } = useSettingsStore();
  const { vaultPath, autoGitCommit } = settings;
  const {
    gitStatus,
    gitCommits,
    gitFilterPath,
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
      } catch {
        if (!cancelled) {
          setLeftContent("");
          setRightContent("");
        }
      } finally {
        if (!cancelled) setLoadingDiff(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [vaultPath, selectedCommit, selectedFile]);

  const groupedCommits = useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      commits: GitCommitInfo[];
    }> = [];
    const byKey = new Map<
      string,
      { key: string; label: string; commits: GitCommitInfo[] }
    >();
    for (const c of gitCommits) {
      const { key, label } = formatDayGroupLabel(c.date);
      let g = byKey.get(key);
      if (!g) {
        g = { key, label, commits: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      g.commits.push(c);
    }
    return groups;
  }, [gitCommits]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  const handleManualSnapshot = async () => {
    setBusy(true);
    try {
      const msg = snapshotMsg.trim() || "manual: snapshot";
      const hash = await createManualSnapshot(msg);
      setSnapshotMsg("");
      showToast(hash ? `已创建快照 ${hash.slice(0, 7)}` : "工作区无新改动");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRollback = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.type === "file") {
        await restoreFileFromCommit(
          confirmAction.commit.hash,
          confirmAction.path
        );
        showToast(
          `已将 ${confirmAction.path} 回档至 ${confirmAction.commit.shortHash}`
        );
      } else {
        await restoreVaultFromCommit(confirmAction.commit.hash);
        showToast(`整库已回档至 ${confirmAction.commit.shortHash}`);
      }
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  };

  const vaultName = vaultPath
    ? vaultPath.split(/[\\/]/).filter(Boolean).pop() || "Vault"
    : "Vault";
  const selectedCommitIdx = selectedCommit
    ? gitCommits.findIndex((c) => c.hash === selectedCommit.hash)
    : -1;
  const prevCommitShort =
    selectedCommitIdx >= 0 && selectedCommitIdx + 1 < gitCommits.length
      ? gitCommits[selectedCommitIdx + 1].shortHash
      : "root";
  const rescuePrefix = gitAdvanced.rollbackBranchPrefix || "rescue/";
  const branchLabel = `${gitStatus?.branch || "main"}${
    selectedCommit ? ` · ${selectedCommit.shortHash}` : ""
  }`;

  return (
    <>
      {/* Left Pane: Commit Timeline & Manual Snapshot (exact Stitch 03_git_history) */}
      <aside
        className="crysto-island flex h-full w-full flex-col justify-between overflow-hidden select-none min-w-0"
        style={{ padding: "var(--panel-pad)", gap: "var(--panel-gap)" }}
      >
        <div
          className="flex flex-1 min-h-0 flex-col"
          style={{ gap: "var(--panel-gap)" }}
        >
          {/* Manual Snapshot Composer */}
          <div
            className="flex shrink-0 flex-col gap-[10px] rounded-[16px] border p-[16px]"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--shadow-island)",
            }}
          >
            <input
              type="text"
              value={snapshotMsg}
              onChange={(e) => setSnapshotMsg(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleManualSnapshot();
                }
              }}
              aria-label="输入存档备注"
              placeholder="输入存档备注…"
              className="w-full rounded-[12px] border px-[14px] py-[9px] text-[13px] leading-[18px] outline-none transition-colors focus:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
            />
            <div className="flex items-center justify-between gap-[8px]">
              <span
                className="text-[11px] leading-[16px]"
                style={{ color: "var(--text-secondary)" }}
              >
                手动创建 Git 快照
              </span>
              <button
                type="button"
                disabled={busy || !gitStatus?.isRepo}
                onClick={handleManualSnapshot}
                className="inline-flex items-center gap-[6px] rounded-[12px] px-[14px] py-[5px] text-[11px] leading-[16px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                <span>存档</span>
                <kbd className="font-mono text-[11px]">Ctrl+⏎</kbd>
              </button>
            </div>
          </div>

          {/* Commit Timeline */}
          <ScrollArea
            className="flex-1 min-h-0"
            viewportClassName="flex flex-col gap-[20px]"
          >
            {!gitStatus?.isRepo ? (
              <div className="flex flex-col items-center gap-[12px] py-[28px] text-center">
                <GitBranch
                  className="h-[22px] w-[22px]"
                  style={{ color: "var(--text-tertiary)" }}
                />
                <span
                  className="text-[12px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  当前笔记库尚未初始化 Git 仓库
                </span>
                <button
                  type="button"
                  onClick={() => initGitRepo()}
                  className="rounded-[12px] px-[14px] py-[6px] text-[12px] font-medium text-white cursor-pointer"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  立即初始化 Git
                </button>
              </div>
            ) : groupedCommits.length === 0 ? (
              <div
                className="px-[8px] py-[20px] text-[12px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                暂无提交历史，可在上方创建第一个快照
              </div>
            ) : (
              groupedCommits.map((group) => (
                <div key={group.key} className="flex flex-col gap-[10px]">
                  <div className="flex items-center justify-between px-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {group.label}
                    </span>
                    <span
                      className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      {group.commits.length}
                    </span>
                  </div>

                  {group.commits.map((commit) => {
                    const active = selectedCommit?.hash === commit.hash;
                    return (
                      <button
                        key={commit.hash}
                        type="button"
                        onClick={() => {
                          setSelectedCommit(commit);
                          setSelectedFile(commit.files[0]?.path ?? null);
                        }}
                        className="flex w-full flex-col gap-[6px] rounded-[16px] border p-[16px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: active
                            ? "var(--mod-bg)"
                            : "var(--bg-surface)",
                          borderColor: active
                            ? "var(--accent)"
                            : "var(--border-default)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-[10px]">
                          <span
                            className="rounded-[8px] px-[10px] py-[3px] font-mono text-[11px] leading-[16px] font-medium"
                            style={{
                              backgroundColor: active
                                ? "var(--bg-surface)"
                                : "var(--bg-panel)",
                              color: active
                                ? "var(--accent-text)"
                                : "var(--text-secondary)",
                            }}
                          >
                            {commit.shortHash}
                          </span>
                          <span
                            className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {formatCommitTime(commit.date)}
                          </span>
                        </div>
                        <span
                          className="line-clamp-2 text-[13px] leading-[18px] font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {commit.message}
                        </span>
                        <span
                          className="text-[11px] leading-[16px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {commit.author || "Crysto"} · {commit.files.length} 个文件
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </ScrollArea>
        </div>

        {/* Repo Summary Footer */}
        <div
          className="flex shrink-0 items-center justify-between border-t pt-[14px] px-[4px]"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span
            className="truncate font-mono text-[11px] leading-[16px] font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            {vaultName}/.git
          </span>
          <span
            className="shrink-0 font-mono text-[11px] leading-[16px] font-medium tabular-nums"
            style={{ color: "var(--text-tertiary)" }}
          >
            {gitCommits.length} 次提交
          </span>
        </div>
      </aside>

      {/* Right Pane: Commit Diff & Rollback Workbench (exact Stitch 03_git_history) */}
      <main className="crysto-island relative flex h-full w-full flex-col justify-between overflow-hidden min-w-0">
        {!selectedCommit ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-[12px] p-[36px] text-center">
            <div
              className="flex h-[52px] w-[52px] items-center justify-center rounded-[16px] border"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border-default)",
                color: "var(--accent)",
              }}
            >
              <History className="h-[22px] w-[22px]" aria-hidden="true" />
            </div>
            <span
              className="text-[16px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              选择一条历史提交查看变更与回档
            </span>
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 flex-col">
            {/* Commit Header */}
            <div
              className="flex flex-wrap shrink-0 items-center justify-between gap-[12px] border-b select-none"
              style={{
                borderColor: "var(--border-subtle)",
                padding: "var(--reader-header-py) var(--reader-header-px)",
              }}
            >
              <div className="flex items-center gap-[10px] min-w-0">
                <GitCommitHorizontal
                  className="h-[18px] w-[18px] shrink-0"
                  style={{ color: "var(--accent)" }}
                  aria-hidden="true"
                />
                <span
                  className="font-mono text-[12px] leading-[19px]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {prevCommitShort} → {selectedCommit.shortHash}
                </span>
                <span
                  className="text-[11px] leading-[16px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {selectedCommit.author || "Crysto"} ·{" "}
                  {formatCommitTime(selectedCommit.date)}
                </span>
              </div>

              <div className="flex items-center gap-[10px] shrink-0">
                <button
                  type="button"
                  disabled={!selectedFile || busy}
                  onClick={() =>
                    selectedFile &&
                    setConfirmAction({
                      type: "file",
                      commit: selectedCommit,
                      path: selectedFile,
                    })
                  }
                  className="inline-flex items-center gap-[6px] rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-primary)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <Undo2 className="h-[15px] w-[15px]" aria-hidden="true" />
                  <span>回档此文件</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setConfirmAction({ type: "vault", commit: selectedCommit })
                  }
                  className="inline-flex items-center gap-[6px] rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  style={{
                    backgroundColor: "var(--del-bg)",
                    borderColor: "var(--del-line)",
                    color: "var(--del-text)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <RotateCcw className="h-[15px] w-[15px]" aria-hidden="true" />
                  <span>整库回档</span>
                </button>
              </div>
            </div>

            {/* Rollback Safety Banner + File Tabs + Diff Canvas */}
            <div
              className="flex-1 min-h-0 overflow-y-auto flex flex-col"
              style={{
                padding: "var(--panel-pad) var(--reader-header-px)",
                gap: "var(--panel-gap)",
              }}
            >
              {/* Rescue Branch Safety Notice */}
              <div
                className="flex flex-wrap items-center justify-between gap-[14px] rounded-[16px] border px-[20px] py-[14px]"
                style={{
                  backgroundColor: "var(--warn-bg)",
                  borderColor: "var(--border-default)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                <div className="flex items-center gap-[10px]">
                  <Shield
                    className="h-[18px] w-[18px] shrink-0"
                    style={{ color: "var(--warn-text)" }}
                    aria-hidden="true"
                  />
                  <span
                    className="text-[13px] leading-[18px] font-medium"
                    style={{ color: "var(--warn-text)" }}
                  >
                    整库回档会覆盖 {selectedCommit.files.length} 个文件 ·
                    当前改动会先无损存入 {rescuePrefix} 分支
                  </span>
                </div>
                <span
                  className="font-mono text-[11px] leading-[16px] font-medium shrink-0"
                  style={{ color: "var(--warn-text)" }}
                >
                  {rescuePrefix}
                  {selectedCommit.shortHash}
                </span>
              </div>

              {/* Changed File Tabs */}
              {selectedCommit.files.length > 0 && (
                <div
                  role="tablist"
                  aria-label="本次提交变更文件"
                  className="flex flex-wrap items-center gap-[10px]"
                >
                  {selectedCommit.files.map((f) => {
                    const active = selectedFile === f.path;
                    const badge = getFileBadgeTokens(f.status);
                    return (
                      <button
                        key={f.path}
                        role="tab"
                        type="button"
                        aria-selected={active}
                        onClick={() => setSelectedFile(f.path)}
                        className="inline-flex items-center gap-[8px] rounded-full border px-[14px] py-[5px] font-mono text-[11px] leading-[16px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: active
                            ? "var(--mod-bg)"
                            : "var(--bg-surface)",
                          borderColor: active
                            ? "var(--accent)"
                            : "var(--border-default)",
                          color: active
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        <span style={{ color: badge.fg }}>{badge.letter}</span>
                        <span>{f.path}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Diff Content */}
              <div className="max-w-3xl flex flex-col gap-[16px]">
                {loadingDiff ? (
                  <div
                    className="py-[24px] text-[13px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    正在读取历史差异…
                  </div>
                ) : selectedFile ? (
                  <RenderedMarkdownDiff
                    original={leftContent}
                    modified={rightContent}
                    mode="review"
                    sideBySide={false}
                    activeHunk={0}
                  />
                ) : (
                  <div
                    className="py-[24px] text-[13px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    该提交没有可展示的文件差异
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Inline Confirmation Toast / Bar */}
        {confirmAction && (
          <div
            className="mx-[20px] mb-[10px] flex items-center justify-between gap-[12px] rounded-[16px] border px-[18px] py-[12px]"
            style={{
              backgroundColor: "var(--del-bg)",
              borderColor: "var(--del-line)",
            }}
          >
            <span
              className="text-[13px] font-medium"
              style={{ color: "var(--del-text)" }}
            >
              {confirmAction.type === "file"
                ? `确认将 ${confirmAction.path} 回档至 ${confirmAction.commit.shortHash}？`
                : `确认将整个笔记库回档至 ${confirmAction.commit.shortHash}？当前状态会先自动存档。`}
            </span>
            <div className="flex items-center gap-[8px] shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-[10px] border px-[12px] py-[5px] text-[12px] cursor-pointer"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-primary)",
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmRollback}
                className="rounded-[10px] px-[12px] py-[5px] text-[12px] font-medium text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: "var(--mark-del)" }}
              >
                确认回档
              </button>
            </div>
          </div>
        )}

        {toast && (
          <div
            className="absolute bottom-[56px] right-[24px] z-30 inline-flex items-center gap-[8px] rounded-full border px-[14px] py-[8px] text-[12px] font-medium"
            style={{
              backgroundColor: "var(--add-bg)",
              borderColor: "var(--add-line)",
              color: "var(--add-text)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <CheckCircle2 className="h-[14px] w-[14px]" />
            <span>{toast}</span>
          </div>
        )}

        {/* Floating Bottom Status Bar */}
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
              {selectedCommit
                ? `${selectedCommit.files.length} 个文件已变更`
                : "Git 历史就绪"}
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
                color: autoGitCommit
                  ? "var(--add-text)"
                  : "var(--text-tertiary)",
              }}
            >
              {autoGitCommit ? "自动快照已开启" : "手动快照模式"}
            </span>
          </div>
        </footer>
      </main>
    </>
  );
}
