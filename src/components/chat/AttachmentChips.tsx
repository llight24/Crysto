import { useState } from "react";
import { FileText, Globe, Image as ImageIcon, Quote, X } from "lucide-react";
import type { ComposerAttachment } from "../../types/chat";

interface AttachmentChipsProps {
  attachments: ComposerAttachment[];
  onRemove?: (id: string) => void;
  readonly?: boolean;
}

export function AttachmentChips({
  attachments,
  onRemove,
  readonly = false,
}: AttachmentChipsProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (attachments.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {attachments.map((att) => {
          const isExpanded = expandedId === att.id;
          if (att.kind === "image") {
            return (
              <div
                key={att.id}
                className="relative flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  className="h-7 w-7 rounded object-cover"
                />
                <div className="flex flex-col max-w-[140px]">
                  <span className="truncate text-[11px] font-medium">
                    {att.name}
                  </span>
                  <span
                    className="flex items-center gap-0.5 text-[10px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <ImageIcon className="h-2.5 w-2.5" />
                    图片素材
                  </span>
                </div>
                {!readonly && onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(att.id)}
                    aria-label="移除图片"
                    className="ml-1 rounded p-0.5 cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          }

          if (att.kind === "url") {
            return (
              <div
                key={att.id}
                className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: isExpanded
                    ? "var(--accent)"
                    : "var(--border-subtle)",
                }}
              >
                <Globe
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : att.id)}
                  className="max-w-[190px] truncate text-left text-[11px] font-medium cursor-pointer"
                  title="点击预览已抓取的 Markdown 正文"
                >
                  {att.page.title}
                </button>
                {!readonly && onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(att.id)}
                    aria-label="移除网页"
                    className="rounded p-0.5 cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          }

          if (att.kind === "quote") {
            return (
              <div
                key={att.id}
                className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: isExpanded
                    ? "var(--accent)"
                    : "var(--border-subtle)",
                }}
              >
                <Quote
                  className="h-3 w-3 shrink-0"
                  style={{ color: "var(--accent-text)" }}
                />
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : att.id)}
                  className="max-w-[190px] truncate text-left text-[11px] font-medium cursor-pointer"
                  title="点击预览划选引用原文"
                >
                  {att.label}
                </button>
                {!readonly && onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(att.id)}
                    aria-label="移除引用"
                    className="rounded p-0.5 cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          }

          return (
            <div
              key={att.id}
              className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: isExpanded
                  ? "var(--accent)"
                  : "var(--border-subtle)",
              }}
            >
              <FileText
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: "var(--success)" }}
              />
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : att.id)}
                className="max-w-[160px] truncate text-left text-[11px] font-medium cursor-pointer"
                title="点击预览文档内容"
              >
                {att.name}
              </button>
              {!readonly && onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(att.id)}
                  aria-label="移除文档"
                  className="rounded p-0.5 cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Expandable preview for clicked URL / File / Quote chip */}
      {expandedId && (() => {
        const target = attachments.find((a) => a.id === expandedId);
        if (!target || target.kind === "image") return null;
        const previewText =
          target.kind === "url" ? target.page.markdown : target.content;
        return (
          <div
            className="rounded-md border p-2 text-[11px] max-h-36 overflow-y-auto whitespace-pre-wrap font-mono"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            {previewText.slice(0, 1500)}
            {previewText.length > 1500 ? "\n…（已截断预览，发送时将传递完整内容）" : ""}
          </div>
        );
      })()}
    </div>
  );
}
