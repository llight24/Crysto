import { useLayoutEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { AttachmentChips } from "./AttachmentChips";
import { ScrollArea } from "../ui/ScrollArea";

export function MessageList() {
  const { activeConversationId, messages, isSending, progressText } =
    useChatStore();
  const {
    pendingChanges,
    activeChangeId,
    setActiveChangeId,
    setActiveRightMode,
    setRightPanelCollapsed,
    openNote,
  } = useVaultStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  const previousConvId = useRef<string | null>(null);
  const previousCount = useRef(0);

  useLayoutEffect(() => {
    const sameConversation =
      activeConversationId !== null &&
      previousConvId.current === activeConversationId;
    const isIncrementalAppend =
      sameConversation &&
      previousCount.current > 0 &&
      messages.length > previousCount.current;

    previousConvId.current = activeConversationId;
    previousCount.current = messages.length;

    if (messages.length === 0 && !isSending) return;

    const smooth =
      isIncrementalAppend &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({
      behavior: smooth ? "smooth" : "instant",
      block: "end",
    });
  }, [activeConversationId, messages.length, isSending]);

  const handleOpenChange = (changeId: string, path: string) => {
    setRightPanelCollapsed(false);
    const stillPending = pendingChanges.some((c) => c.id === changeId);
    if (stillPending) {
      setActiveChangeId(changeId);
      setActiveRightMode("review");
    } else {
      openNote(path).catch(() => {});
    }
  };

  if (messages.length === 0 && !isSending) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="text-sm font-semibold">发送素材，让 AI 为你整理笔记库</div>
        <p
          className="max-w-xs text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          支持输入纯文本 / Markdown、抓取网页正文、拖入 `.md` 文档或粘贴截图（需多模态模型）。AI
          整理后的所有修改都会先进入右侧审阅窗口等待你确认。
        </p>
      </div>
    );
  }

  return (
    <ScrollArea
      className="flex-1"
      viewportClassName="px-[20px] py-[20px] flex flex-col gap-[24px]"
    >
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        const timeStr = new Date(msg.createdAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });

        if (isUser) {
          return (
            <div
              key={msg.id}
              className="flex w-full flex-col gap-[12px] rounded-[16px] border p-[16px]"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border-default)",
                boxShadow: "var(--shadow-island)",
              }}
            >
              <div className="flex items-center justify-between gap-[8px]">
                <span
                  className="text-[11px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  你
                </span>
                <span
                  className="font-mono text-[11px] tabular-nums"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {timeStr}
                </span>
              </div>

              {msg.content && (
                <div
                  className="whitespace-pre-wrap break-words text-[14px] leading-[1.6]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {msg.content}
                </div>
              )}

              {msg.attachments.length > 0 && (
                <AttachmentChips attachments={msg.attachments} readonly />
              )}
            </div>
          );
        }

        return (
          <div key={msg.id} className="flex w-full flex-col gap-[14px]">
            {/* AI Meta */}
            <div className="flex items-center justify-between gap-[8px]">
              <div className="flex items-center gap-[8px]">
                <span
                  className="text-[13px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Crysto
                </span>
              </div>
              <span
                className="font-mono text-[11px] tabular-nums"
                style={{ color: "var(--text-tertiary)" }}
              >
                {timeStr}
              </span>
            </div>

            {msg.attachments.length > 0 && (
              <AttachmentChips attachments={msg.attachments} readonly />
            )}

            {msg.content && (
              <div
                className="md-preview break-words text-[14px] leading-[1.6]"
                style={{ color: "var(--text-primary)" }}
              >
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {msg.content}
                </ReactMarkdown>
              </div>
            )}

            {msg.changes.length > 0 && (
              <div className="flex flex-col gap-[10px]">
                <div className="flex items-center justify-between">
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    笔记变更提案 ({msg.changes.length})
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    点击定位右侧 Diff
                  </span>
                </div>

                {/* Structured Change Proposal Cards (Stitch v2.0) */}
                <div className="flex flex-col gap-[8px]">
                  {msg.changes.map((ch) => {
                    const isPending = pendingChanges.some(
                      (p) => p.id === ch.changeId
                    );
                    const isActive = isPending && activeChangeId === ch.changeId;
                    const badgeBg =
                      ch.action === "create"
                        ? "var(--add-bg)"
                        : ch.action === "delete"
                          ? "var(--del-bg)"
                          : isActive
                            ? "var(--bg-surface)"
                            : "var(--mod-bg)";
                    const badgeFg =
                      ch.action === "create"
                        ? "var(--add-text)"
                        : ch.action === "delete"
                          ? "var(--del-text)"
                          : "var(--mod-text)";
                    const badgeLabel =
                      ch.action === "create"
                        ? "A"
                        : ch.action === "delete"
                          ? "D"
                          : "M";

                    return (
                      <button
                        key={ch.changeId}
                        type="button"
                        onClick={() => handleOpenChange(ch.changeId, ch.path)}
                        className="flex w-full items-center justify-between gap-[12px] rounded-[14px] border px-[14px] py-[11px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: isActive
                            ? "var(--mod-bg)"
                            : "var(--bg-surface)",
                          borderColor: isActive
                            ? "var(--accent)"
                            : "var(--border-default)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        <div className="flex items-center gap-[10px] min-w-0">
                          <span
                            className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] font-mono text-[11px] font-semibold"
                            style={{
                              backgroundColor: badgeBg,
                              color: badgeFg,
                            }}
                          >
                            {badgeLabel}
                          </span>
                          <div className="flex flex-col gap-[2px] min-w-0">
                            <span
                              className="truncate font-mono text-[12px] font-medium"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {ch.path}
                            </span>
                            {ch.reason && (
                              <span
                                className="truncate text-[11px]"
                                style={{ color: "var(--text-secondary)" }}
                              >
                                {ch.reason}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-[6px] shrink-0">
                          <span
                            className="rounded-full px-[8px] py-[2px] text-[11px] font-medium"
                            style={{
                              backgroundColor: isPending
                                ? "var(--warn-soft)"
                                : "var(--bg-panel)",
                              color: isPending
                                ? "var(--warn-text)"
                                : "var(--text-tertiary)",
                            }}
                          >
                            {isPending ? "待审阅" : "已处理"}
                          </span>
                          <ChevronRight
                            className="h-[13px] w-[13px]"
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {isSending && (
        <div
          className="flex items-center gap-2.5 text-xs"
          style={{ color: "var(--text-secondary)" }}
        >
          <div
            className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          </div>
          <span>{progressText || "AI 正在整理中…"}</span>
        </div>
      )}

      <div ref={bottomRef} />
    </ScrollArea>
  );
}
