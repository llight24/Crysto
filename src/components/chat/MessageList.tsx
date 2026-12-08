import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  FileDiff,
  Loader2,
  Sparkles,
  User,
} from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { AttachmentChips } from "./AttachmentChips";
import { ScrollArea } from "../ui/ScrollArea";

export function MessageList() {
  const { messages, isSending, progressText } = useChatStore();
  const { pendingChanges, setActiveChangeId, setActiveRightMode, openNote } =
    useVaultStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isSending, progressText]);

  const handleOpenChange = (changeId: string, path: string) => {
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
          整理后的所有修改都会先进入右侧 VS Code 风格 Diff 窗口等待你审阅。
        </p>
      </div>
    );
  }

  return (
    <ScrollArea
      className="flex-1"
      viewportClassName="px-3.5 py-4 flex flex-col gap-4"
    >
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        return (
          <div key={msg.id} className="flex gap-2.5 items-start">
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md mt-0.5"
              style={{
                backgroundColor: isUser
                  ? "var(--bg-elevated)"
                  : "var(--accent-soft)",
                color: isUser ? "var(--text-secondary)" : "var(--accent)",
              }}
            >
              {isUser ? (
                <User className="h-3.5 w-3.5" />
              ) : (
                <Bot className="h-3.5 w-3.5" />
              )}
            </div>

            <div className="flex flex-1 flex-col gap-2 min-w-0">
              <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
                  {isUser ? "我" : "Crysto AI"}
                </span>
                <span>
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>

              {msg.attachments.length > 0 && (
                <AttachmentChips attachments={msg.attachments} readonly />
              )}

              {msg.content && (
                <div
                  className="rounded-lg px-3 py-2 text-xs leading-relaxed break-words"
                  style={{
                    backgroundColor: isUser
                      ? "var(--bg-elevated)"
                      : "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  {isUser ? (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  ) : (
                    <div className="md-preview text-xs">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              )}

              {msg.changes.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-0.5">
                  <div
                    className="text-[11px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    已生成的笔记变更（点击在右侧审阅）：
                  </div>
                  <div className="flex flex-col gap-1">
                    {msg.changes.map((ch) => {
                      const isPending = pendingChanges.some(
                        (p) => p.id === ch.changeId
                      );
                      const badgeColor =
                        ch.action === "create"
                          ? "var(--success)"
                          : ch.action === "delete"
                            ? "var(--danger)"
                            : "var(--accent)";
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
                          className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer"
                          style={{
                            backgroundColor: "var(--bg-elevated)",
                            borderColor: "var(--border-subtle)",
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileDiff
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: badgeColor }}
                            />
                            <span
                              className="font-mono text-[10px] font-bold"
                              style={{ color: badgeColor }}
                            >
                              {badgeLabel}
                            </span>
                            <span className="truncate font-medium">
                              {ch.path}
                            </span>
                          </div>
                          <span
                            className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                            style={{
                              backgroundColor: isPending
                                ? "var(--warn-soft)"
                                : "var(--bg-surface)",
                              color: isPending
                                ? "var(--warn)"
                                : "var(--text-muted)",
                            }}
                          >
                            {isPending ? "待审阅" : "已处理"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}

      {isSending && (
        <div className="flex items-center gap-2.5 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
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
