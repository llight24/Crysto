import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { AttachmentChips } from "./AttachmentChips";
import { ScrollArea } from "../ui/ScrollArea";

export function MessageList() {
  const { messages, isSending, progressText } = useChatStore();
  const {
    pendingChanges,
    activeChangeId,
    setActiveChangeId,
    setActiveRightMode,
    setRightPanelCollapsed,
    openNote,
  } = useVaultStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isSending, progressText]);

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
      viewportClassName="px-[22px] py-[20px] flex flex-col gap-[24px]"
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
              className="flex w-full flex-col gap-[10px] rounded-[16px] px-[16px] py-[14px]"
              style={{ backgroundColor: "var(--bg-panel)" }}
            >
              <div className="flex items-center gap-[6px]">
                <div
                  className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border text-[11px] font-semibold"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-secondary)",
                  }}
                >
                  你
                </div>
                <span
                  className="text-[14px] font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  你
                </span>
                <span
                  className="font-mono text-[11px]"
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
          <div key={msg.id} className="flex w-full flex-col gap-[11px]">
            {/* AI Meta (22x22 gradient avatar + Crysto + time, exact Crysto 2.0) */}
            <div className="flex items-center gap-[6px]">
              <div
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px]"
                style={{
                  background:
                    "linear-gradient(225deg, var(--accent-strong) 0%, var(--accent) 100%)",
                }}
              >
                <Sparkles className="h-[10px] w-[10px] text-white" />
              </div>
              <span
                className="text-[14px] font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                Crysto
              </span>
              <span
                className="font-mono text-[11px]"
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
              <div className="flex flex-col gap-[6px]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-[5px]">
                    <span
                      className="text-[13px] font-semibold tracking-[0.8px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      笔记变更提案
                    </span>
                    <span
                      className="rounded-full px-[5px] font-mono text-[11px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {msg.changes.length}
                    </span>
                  </div>
                  <span
                    className="text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    点击定位到右侧 Diff
                  </span>
                </div>

                {/* Unified rounded Proposal List (exact Crysto 2.0 r=12) */}
                <div
                  className="flex flex-col overflow-hidden rounded-[12px] border divide-y"
                  style={{
                    borderColor: "var(--border-default)",
                  }}
                >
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
                        className="flex min-h-[48px] w-full items-center gap-[9px] px-[12px] py-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: isActive
                            ? "var(--accent-soft)"
                            : "var(--bg-surface)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <span
                          className="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[4px] font-mono text-[11px] font-semibold"
                          style={{
                            backgroundColor: badgeBg,
                            color: badgeFg,
                          }}
                        >
                          {badgeLabel}
                        </span>
                        <div className="flex flex-1 flex-col gap-[2px] min-w-0">
                          <span
                            className="truncate font-mono text-[11px] font-medium"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {ch.path}
                          </span>
                          {ch.reason && (
                            <span
                              className="truncate text-[11px]"
                              style={{ color: "var(--text-tertiary)" }}
                            >
                              {ch.reason}
                            </span>
                          )}
                        </div>
                        <span
                          className="shrink-0 rounded-full px-[6px] py-[2px] text-[11px] font-medium"
                          style={{
                            backgroundColor: isPending
                              ? "var(--accent-soft)"
                              : "var(--bg-panel)",
                            color: isPending
                              ? "var(--accent-text)"
                              : "var(--text-tertiary)",
                          }}
                        >
                          {isPending ? "待审阅" : "已处理"}
                        </span>
                        <ChevronRight
                          className="h-[11px] w-[11px] shrink-0"
                          style={{ color: "var(--text-tertiary)" }}
                        />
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
