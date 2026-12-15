import { useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Files,
  GitCommitHorizontal,
  X,
} from "lucide-react";
import type { PendingChange } from "../../types/vault";
import { extractHunkSummaries } from "./RenderedMarkdownDiff";
import { ScrollArea } from "../ui/ScrollArea";

interface ReviewSidebarProps {
  width?: number;
  pendingChanges: PendingChange[];
  activeChange: PendingChange | null;
  activeHunk: number;
  baseCommitShort: string | null;
  processing: boolean;
  onSelectChange: (id: string) => void;
  onJumpToHunk: (hunkIndex: number) => void;
  onAcceptChange: (id: string) => void;
  onRejectChange: (id: string) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}

type FilterMode = "all" | "pending";

export function ReviewSidebar({
  width = 338,
  pendingChanges,
  activeChange,
  activeHunk,
  baseCommitShort,
  processing,
  onSelectChange,
  onJumpToHunk,
  onAcceptChange,
  onRejectChange,
  onAcceptAll,
  onRejectAll,
}: ReviewSidebarProps) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedHunk, setExpandedHunk] = useState<number | null>(1);
  const [confirmedMap, setConfirmedMap] = useState<
    Record<string, Record<number, "accepted" | "rejected">>
  >({});

  const activeHunks = useMemo(() => {
    if (!activeChange) return [];
    return extractHunkSummaries(
      activeChange.originalContent,
      activeChange.proposedContent
    );
  }, [activeChange]);

  const activeConfirmed = activeChange
    ? confirmedMap[activeChange.id] ?? {}
    : {};
  const confirmedCount = Object.keys(activeConfirmed).length;

  const markHunk = (hunkIndex: number, status: "accepted" | "rejected") => {
    if (!activeChange) return;
    setConfirmedMap((prev) => ({
      ...prev,
      [activeChange.id]: {
        ...(prev[activeChange.id] ?? {}),
        [hunkIndex]: status,
      },
    }));
    // Auto-advance to next unconfirmed hunk
    const nextPending = activeHunks.find(
      (h) =>
        h.hunkIndex > hunkIndex &&
        !(activeConfirmed[h.hunkIndex] || h.hunkIndex === hunkIndex)
    );
    if (nextPending) {
      setExpandedHunk(nextPending.hunkIndex);
      onJumpToHunk(nextPending.hunkIndex);
    }
  };

  const visibleHunks = useMemo(() => {
    if (filter === "all") return activeHunks;
    return activeHunks.filter((h) => !activeConfirmed[h.hunkIndex]);
  }, [filter, activeHunks, activeConfirmed]);

  return (
    <aside
      className="flex shrink-0 flex-col h-full overflow-hidden border-l select-none"
      style={{
        width: `${width}px`,
        backgroundColor: "var(--rail)",
        borderLeftColor: "var(--border-subtle)",
      }}
    >
      {/* 审阅操作栏 (52px, border-b border-default, exact Q1Lw9Y spec) */}
      <div
        className="flex h-[52px] shrink-0 items-center gap-[6px] border-b px-[14px] whitespace-nowrap"
        style={{ borderColor: "var(--border-default)" }}
      >
        <Files
          className="h-[15px] w-[15px] shrink-0"
          style={{ color: "var(--accent-text)" }}
          aria-hidden="true"
        />
        <span
          className="text-[14px] font-semibold shrink-0"
          style={{ color: "var(--text-primary)" }}
        >
          变更审阅
        </span>
        <div className="flex-1" />
        <div className="flex items-center gap-[5px] shrink-0">
          <button
            type="button"
            disabled={processing || pendingChanges.length === 0}
            onClick={onRejectAll}
            className="flex items-center gap-[4px] rounded-[5px] border px-[7px] py-[4px] text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
            style={{
              backgroundColor: "transparent",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            <X
              className="h-[11px] w-[11px] shrink-0"
              style={{ color: "var(--text-tertiary)" }}
            />
            <span>全部拒绝</span>
          </button>
          <button
            type="button"
            disabled={processing || pendingChanges.length === 0}
            onClick={onAcceptAll}
            className="flex items-center gap-[4px] rounded-[5px] border px-[7px] py-[4px] text-[11px] font-medium whitespace-nowrap cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-45"
            style={{
              backgroundColor: "var(--accent-soft)",
              borderColor: "var(--accent-line)",
              color: "var(--accent-text)",
            }}
          >
            <CheckCheck className="h-[11px] w-[11px] shrink-0" />
            <span>全部接受</span>
          </button>
        </div>
      </div>

      {/* 文件与变更列表 */}
      <ScrollArea
        className="flex-1"
        viewportClassName="px-[12px] pb-3 flex flex-col gap-[4px]"
      >
        {/* 筛选变更 (62px, exact Q1Lw9Y spec) */}
        <div className="flex h-[62px] shrink-0 items-center gap-[5px] px-[4px]">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="flex h-[25px] items-center rounded-[14px] border px-[10px] text-[12px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor:
                filter === "all" ? "var(--bg-surface)" : "transparent",
              borderColor:
                filter === "all" ? "var(--border-default)" : "transparent",
              color:
                filter === "all"
                  ? "var(--text-primary)"
                  : "var(--text-tertiary)",
            }}
          >
            全部文件
          </button>
          <button
            type="button"
            onClick={() => setFilter("pending")}
            className="flex h-[25px] items-center rounded-[14px] border px-[10px] text-[12px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor:
                filter === "pending" ? "var(--bg-surface)" : "transparent",
              borderColor:
                filter === "pending" ? "var(--border-default)" : "transparent",
              color:
                filter === "pending"
                  ? "var(--text-primary)"
                  : "var(--text-tertiary)",
            }}
          >
            待确认
          </button>
          <div className="flex-1" />
          <span
            className="text-[11px] shrink-0"
            style={{ color: "var(--text-tertiary)" }}
          >
            {pendingChanges.length} 个文件
          </span>
        </div>

        {/* Pending files & active file hunks */}
        {pendingChanges.length === 0 ? (
          <div
            className="px-2 py-8 text-center text-[11px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            暂无待审阅变更
          </div>
        ) : (
          pendingChanges.map((ch) => {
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
            ch.action === "create" ? "A" : ch.action === "delete" ? "D" : "M";
          const rightMeta = isActive
            ? `${activeHunks.length} 处`
            : ch.action === "create"
              ? "新增"
              : ch.action === "delete"
                ? "删除"
                : "修改";

          return (
            <div key={ch.id} className="flex flex-col gap-[4px]">
              <button
                type="button"
                onClick={() => onSelectChange(ch.id)}
                className="flex h-[40px] w-full items-center gap-[7px] rounded-[8px] px-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              >
                {isActive ? (
                  <ChevronDown
                    className="h-[12px] w-[12px] shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                  />
                ) : (
                  <ChevronRight
                    className="h-[12px] w-[12px] shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                  />
                )}
                <span
                  className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] font-mono text-[11px] font-semibold"
                  style={{ backgroundColor: badgeBg, color: badgeFg }}
                >
                  {badgeLetter}
                </span>
                <span
                  className={`flex-1 truncate text-[13px] ${
                    isActive ? "font-semibold" : "font-medium"
                  }`}
                  style={{
                    color: isActive
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  }}
                >
                  {ch.path}
                </span>
                <span
                  className="shrink-0 text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {rightMeta}
                </span>
              </button>

              {isActive && (
                <div className="flex flex-col gap-[4px] pb-[6px]">
                  {visibleHunks.map((h) => {
                    const isExpanded =
                      expandedHunk === h.hunkIndex ||
                      activeHunk === h.hunkIndex;
                    const decision = activeConfirmed[h.hunkIndex];
                    const dotColor =
                      h.kind === "add"
                        ? "var(--mark-add)"
                        : h.kind === "del"
                          ? "var(--mark-del)"
                          : "var(--mark-mod)";

                    if (isExpanded) {
                      return (
                        <div
                          key={h.hunkIndex}
                          className="flex flex-col gap-[12px] rounded-[12px] border p-[12px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-default)",
                          }}
                        >
                          {/* 变更位置 */}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHunk(
                                expandedHunk === h.hunkIndex
                                  ? null
                                  : h.hunkIndex
                              )
                            }
                            className="flex w-full items-center gap-[9px] pl-[4px] text-left cursor-pointer"
                          >
                            <span
                              className="h-[6px] w-[6px] shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <span
                              className="flex-1 truncate text-[12.5px] font-semibold"
                              style={{ color: "var(--accent-text)" }}
                            >
                              {h.title}
                            </span>
                            {decision ? (
                              <Check
                                className="h-[14px] w-[14px] shrink-0"
                                style={{
                                  color:
                                    decision === "accepted"
                                      ? "var(--add-text)"
                                      : "var(--del-text)",
                                }}
                              />
                            ) : (
                              <span
                                className="shrink-0 rounded-[10px] px-[7px] py-[2px] text-[10.5px] font-medium"
                                style={{
                                  backgroundColor: "var(--warn-soft)",
                                  color: "var(--warn-text)",
                                }}
                              >
                                待确认
                              </span>
                            )}
                          </button>

                          {/* 原文和建议 */}
                          <div className="flex flex-col overflow-hidden rounded-[7px]">
                            {h.removedText && (
                              <div
                                className="flex items-start gap-[8px] px-[10px] py-[8px] text-[12px]"
                                style={{
                                  backgroundColor: "var(--del-bg)",
                                  color: "var(--del-text)",
                                }}
                              >
                                <span className="font-medium shrink-0">−</span>
                                <span className="line-clamp-2 break-words">
                                  {h.removedText}
                                </span>
                              </div>
                            )}
                            {h.addedText && (
                              <div
                                className="flex items-start gap-[8px] px-[10px] py-[8px] text-[12px]"
                                style={{
                                  backgroundColor: "var(--add-bg)",
                                  color: "var(--add-text)",
                                }}
                              >
                                <span className="font-medium shrink-0">+</span>
                                <span className="line-clamp-2 break-words">
                                  {h.addedText}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* 逐处操作 */}
                          <div className="flex items-center gap-[6px]">
                            <button
                              type="button"
                              onClick={() => onJumpToHunk(h.hunkIndex)}
                              className="flex items-center gap-[5px] text-[11px] cursor-pointer hover:underline"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              <Crosshair className="h-[13px] w-[13px]" />
                              <span>定位正文</span>
                            </button>
                            <div className="flex-1" />
                            <button
                              type="button"
                              onClick={() => markHunk(h.hunkIndex, "rejected")}
                              className="flex h-[27px] items-center gap-[4px] rounded-[7px] border px-[11px] text-[11.5px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                              style={{
                                backgroundColor: "var(--bg-surface)",
                                borderColor: "var(--border-default)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              <X className="h-[12px] w-[12px]" />
                              <span>拒绝</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => markHunk(h.hunkIndex, "accepted")}
                              className="flex h-[27px] items-center gap-[4px] rounded-[7px] px-[11px] text-[11.5px] font-medium text-white cursor-pointer transition-opacity hover:opacity-95"
                              style={{ backgroundColor: "var(--accent)" }}
                            >
                              <Check className="h-[12px] w-[12px]" />
                              <span>接受</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={h.hunkIndex}
                        type="button"
                        onClick={() => {
                          setExpandedHunk(h.hunkIndex);
                          onJumpToHunk(h.hunkIndex);
                        }}
                        className="flex h-[38px] w-full items-center gap-[9px] rounded-[10px] pr-[12px] pl-[28px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <span
                          className="h-[6px] w-[6px] shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span
                          className="flex-1 truncate text-[12.5px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {h.title}
                        </span>
                        {decision ? (
                          <Check
                            className="h-[14px] w-[14px] shrink-0"
                            style={{
                              color:
                                decision === "accepted"
                                  ? "var(--add-text)"
                                  : "var(--del-text)",
                            }}
                          />
                        ) : (
                          <span
                            className="shrink-0 rounded-[10px] px-[7px] py-[2px] text-[10.5px] font-medium"
                            style={{
                              backgroundColor: "var(--warn-soft)",
                              color: "var(--warn-text)",
                            }}
                          >
                            待确认
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Quick file-level accept/reject when no hunks parsed */}
                  {activeHunks.length === 0 && (
                    <div className="flex items-center justify-end gap-2 px-2 py-2">
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => onRejectChange(ch.id)}
                        className="rounded-[7px] border px-2.5 py-1 text-[11px] cursor-pointer"
                        style={{
                          borderColor: "var(--border-default)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        拒绝此文件
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => onAcceptChange(ch.id)}
                        className="rounded-[7px] px-2.5 py-1 text-[11px] text-white cursor-pointer"
                        style={{ backgroundColor: "var(--accent)" }}
                      >
                        接受此文件
                      </button>
                    </div>
                  )}
                </div>
              )}

              {isActive && pendingChanges.length > 1 && (
                <div
                  className="my-[2px] h-[1px] w-full"
                  style={{ backgroundColor: "var(--border-default)" }}
                />
              )}
            </div>
          );
        })
        )}
      </ScrollArea>

      {/* 审阅侧栏状态栏 (32px, bg-panel, exact Q1Lw9Y spec) */}
      <footer
        className="flex h-[32px] shrink-0 items-center gap-[6px] border-t px-[14px] whitespace-nowrap overflow-hidden select-none"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {baseCommitShort && (
          <span
            className="flex items-center gap-[4px] rounded-[3px] border px-[5px] py-[1px] shrink-0"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-tertiary)",
            }}
          >
            <GitCommitHorizontal className="h-[9px] w-[9px]" />
            <span className="font-mono text-[11px]">{baseCommitShort}</span>
          </span>
        )}
        <div className="flex-1" />
        <CheckCheck
          className="h-[13px] w-[13px] shrink-0"
          style={{ color: "var(--add-text)" }}
        />
        <span
          className="text-[11px] shrink-0"
          style={{ color: "var(--text-tertiary)" }}
        >
          当前文件已确认 {confirmedCount} / {activeHunks.length}
        </span>
      </footer>
    </aside>
  );
}
