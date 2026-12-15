import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Shield,
  ShieldCheck,
  ShieldOff,
  Square,
  X,
} from "lucide-react";
import type { ComposerAttachment } from "../../types/chat";
import type { WritePermissionMode } from "../../types/model";
import { tauriApi } from "../../services/tauriApi";
import { useChatStore } from "../../store/useChatStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { ModelSelectorMenu } from "./ModelSelectorMenu";

const SINGLE_URL_REGEX = /^https?:\/\/[^\s<>()]+$/i;

const PERMISSION_OPTIONS: Array<{
  mode: WritePermissionMode;
  label: string;
  desc: string;
  hint: string;
}> = [
  {
    mode: "ask",
    label: "请求审阅",
    desc: "每次写入前都逐项确认",
    hint: "请求审阅：每处变更都需你确认后才会写入本地文件",
  },
  {
    mode: "auto",
    label: "自动审阅",
    desc: "安全动作自动接受，其余询问",
    hint: "自动审阅：新建笔记自动写入，修改与删除仍需你确认",
  },
  {
    mode: "full",
    label: "完全访问",
    desc: "不再询问，直接修改磁盘文件",
    hint: "完全访问：不再询问，AI 将直接修改本地磁盘文件",
  },
];

// Inline Lucide-style SVG strings for contentEditable inline reference chips
const INLINE_SVG = {
  url: `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;display:inline-block;vertical-align:-1.5px"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
  file: `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;display:inline-block;vertical-align:-1.5px"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>`,
  image: `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;display:inline-block;vertical-align:-1.5px"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
  quote: `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;display:inline-block;vertical-align:-1.5px"><path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/></svg>`,
};

function formatQuoteLabel(content: string, sourcePath?: string): string {
  const singleLine = content.replace(/\s+/g, " ").trim();
  const snippet =
    singleLine.length > 16 ? `${singleLine.slice(0, 15)}…` : singleLine;
  if (sourcePath) {
    const fileName = sourcePath.split("/").pop()?.replace(/\.md$/i, "") || sourcePath;
    return `${fileName} · “${snippet}”`;
  }
  return `“${snippet}”`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function formatShortUrl(rawUrl: string): string {
  const stripped = rawUrl.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return stripped.length > 28 ? `${stripped.slice(0, 27)}…` : stripped;
}

export function Composer() {
  const {
    sendMessage,
    isSending,
    cancelSend,
    errorText,
    clearError,
    pendingQuotes,
    consumePendingQuotes,
  } = useChatStore();
  const {
    models,
    writePermission,
    setWritePermission,
    setSettingsDialogOpen,
    getActiveModel,
  } = useSettingsStore();

  const activeModel = getActiveModel();
  const supportsVision = activeModel?.capabilities.vision ?? false;

  const [hasText, setHasText] = useState(false);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [fetchingCount, setFetchingCount] = useState(0);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [permMenuOpen, setPermMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const permMenuRef = useRef<HTMLDivElement>(null);
  const screenshotCounterRef = useRef(0);

  useEffect(() => {
    if (!permMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        permMenuRef.current &&
        !permMenuRef.current.contains(e.target as Node)
      ) {
        setPermMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [permMenuOpen]);

  const imageAttachments = useMemo(
    () =>
      attachments.filter(
        (a): a is Extract<ComposerAttachment, { kind: "image" }> =>
          a.kind === "image"
      ),
    [attachments]
  );

  const blockedByVision = imageAttachments.length > 0 && !supportsVision;

  const insertInlineRef = (
    id: string,
    kind: "url" | "file" | "image" | "quote",
    label: string,
    tooltip?: string
  ) => {
    const editor = editorRef.current;
    if (!editor) return;

    const span = document.createElement("span");
    span.className = "composer-inline-ref";
    span.contentEditable = "false";
    span.dataset.attId = id;
    span.dataset.attKind = kind;
    if (tooltip) span.title = tooltip;
    span.innerHTML = `${INLINE_SVG[kind]}<span>${label.replace(/</g, "&lt;")}</span>`;

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(span);
      const space = document.createTextNode(" ");
      span.after(space);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      editor.appendChild(span);
      editor.appendChild(document.createTextNode(" "));
    }

    setHasText(true);
  };

  // Consume text selections sent from the right-hand WYSIWYG Markdown editor
  useEffect(() => {
    if (pendingQuotes.length === 0) return;
    const queued = consumePendingQuotes();
    if (queued.length === 0) return;

    for (const q of queued) {
      const label = formatQuoteLabel(q.content, q.sourcePath);
      setAttachments((prev) => [
        ...prev,
        {
          id: q.id,
          kind: "quote",
          sourcePath: q.sourcePath,
          label,
          content: q.content,
        },
      ]);
      insertInlineRef(
        q.id,
        "quote",
        label,
        `${q.sourcePath ? `${q.sourcePath}\n` : ""}${q.content.slice(0, 400)}`
      );
    }

    // Focus composer at the end so user can immediately type instructions
    const editor = editorRef.current;
    if (editor) {
      editor.focus();
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuotes.length]);

  const syncEditorState = () => {
    const editor = editorRef.current;
    if (!editor) return;

    // Keep attachments in sync if user backspaced/deleted an inline reference token
    const presentIds = new Set(
      Array.from(editor.querySelectorAll<HTMLElement>("[data-att-id]")).map(
        (el) => el.dataset.attId || ""
      )
    );
    setAttachments((prev) => {
      const next = prev.filter((a) => presentIds.has(a.id));
      return next.length === prev.length ? prev : next;
    });

    const plain = (editor.textContent || "").trim();
    setHasText(plain.length > 0 || presentIds.size > 0);
  };

  const removeAttachmentAndToken = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    const editor = editorRef.current;
    if (editor) {
      editor
        .querySelectorAll<HTMLElement>(`[data-att-id="${CSS.escape(id)}"]`)
        .forEach((el) => el.remove());
      syncEditorState();
    }
  };

  const handleScrapeAndInsertUrl = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    const id = crypto.randomUUID();
    const shortLabel = formatShortUrl(trimmed);
    insertInlineRef(id, "url", `${shortLabel} (抓取中…)`);
    setFetchingCount((c) => c + 1);
    setLocalNotice(null);

    try {
      const page = await tauriApi.fetchUrlAsMarkdown(trimmed);
      setAttachments((prev) => [...prev, { id, kind: "url", page }]);
      const el = editorRef.current?.querySelector<HTMLElement>(
        `[data-att-id="${CSS.escape(id)}"]`
      );
      if (el) {
        const textSpan = el.querySelector("span");
        if (textSpan) textSpan.textContent = shortLabel;
        el.title = `${page.title}\n${page.url}`;
      }
    } catch (err) {
      removeAttachmentAndToken(id);
      setLocalNotice(
        `网页抓取失败：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setFetchingCount((c) => Math.max(0, c - 1));
    }
  };

  const handleAddImages = async (files: FileList | File[]) => {
    if (!supportsVision) {
      setLocalNotice(
        "当前模型未开启「多模态 / 视觉」支持，图片与截图功能不可用。请切换支持视觉的模型或在设置中启用。"
      );
      return;
    }
    setLocalNotice(null);
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      const dataUrl = await fileToDataUrl(file);
      screenshotCounterRef.current += 1;
      const label = `截图 ${screenshotCounterRef.current}`;
      const id = crypto.randomUUID();
      setAttachments((prev) => [
        ...prev,
        {
          id,
          kind: "image",
          name: file.name || `${label}.png`,
          mimeType: file.type,
          dataUrl,
        },
      ]);
      insertInlineRef(id, "image", label);
    }
  };

  const handleAddTextFiles = async (files: FileList | File[]) => {
    setLocalNotice(null);
    for (const file of Array.from(files)) {
      const content = await file.text();
      const id = crypto.randomUUID();
      setAttachments((prev) => [
        ...prev,
        {
          id,
          kind: "file",
          name: file.name,
          content,
        },
      ]);
      insertInlineRef(id, "file", file.name);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageItems = items.filter((item) => item.type.startsWith("image/"));
    if (imageItems.length > 0) {
      e.preventDefault();
      if (!supportsVision) {
        setLocalNotice(
          "检测到粘贴截图，但当前模型不支持多模态识别，请先切换至支持视觉的模型。"
        );
        return;
      }
      const files = imageItems
        .map((i) => i.getAsFile())
        .filter((f): f is File => f !== null);
      await handleAddImages(files);
      return;
    }

    const pastedText = e.clipboardData.getData("text/plain");
    if (SINGLE_URL_REGEX.test(pastedText.trim())) {
      e.preventDefault();
      await handleScrapeAndInsertUrl(pastedText.trim());
      return;
    }

    // Paste plain text cleanly without rich HTML formatting
    e.preventDefault();
    document.execCommand("insertText", false, pastedText);
    syncEditorState();
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const images = files.filter((f) => f.type.startsWith("image/"));
    const docs = files.filter(
      (f) =>
        f.name.endsWith(".md") ||
        f.name.endsWith(".markdown") ||
        f.name.endsWith(".txt")
    );
    if (images.length > 0) await handleAddImages(images);
    if (docs.length > 0) await handleAddTextFiles(docs);
  };

  const handleSend = async () => {
    if (isSending || blockedByVision || fetchingCount > 0) return;
    const editor = editorRef.current;
    const rawText = (editor?.innerText || "").trim();
    if (!rawText && attachments.length === 0) return;

    const payloadAttachments = attachments;
    if (editor) editor.innerHTML = "";
    screenshotCounterRef.current = 0;
    setHasText(false);
    setAttachments([]);
    setLocalNotice(null);
    clearError();
    await sendMessage(rawText, payloadAttachments);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key !== "Enter") return;

    // Ctrl+Enter / Cmd+Enter: no action
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      return;
    }

    // Shift+Enter: insert newline (native contentEditable behavior)
    if (e.shiftKey) {
      return;
    }

    // Plain Enter: send message
    if (!e.altKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const currentPerm =
    PERMISSION_OPTIONS.find((p) => p.mode === writePermission) ??
    PERMISSION_OPTIONS[0];

  const canSend =
    !blockedByVision &&
    fetchingCount === 0 &&
    (hasText || attachments.length > 0);

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="flex flex-col gap-[6px] px-[18px] pt-[10px] pb-[12px] shrink-0"
      style={{
        backgroundColor: "var(--bg-app)",
      }}
    >
      {/* Error / Notice strip */}
      {(errorText || localNotice || blockedByVision) && (
        <div
          className="flex items-start gap-2 rounded-[6px] border px-2.5 py-1.5 text-[11px]"
          style={{
            backgroundColor: "var(--del-bg)",
            borderColor: "var(--del-line)",
            color: "var(--del)",
          }}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span className="flex-1">
            {blockedByVision
              ? "输入框包含图片附件，但当前模型不支持多模态识别。请移除图片或切换支持视觉的模型。"
              : errorText || localNotice}
          </span>
        </div>
      )}

      {/* Composer Card (exact Crysto 2.0: bg-surface, border-strong, r=16, p=12px 14px, shadow-card) */}
      <div
        className="flex flex-col gap-[8px] rounded-[16px] border px-[14px] py-[12px]"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        {/* Image Preview Row (72x48 cards with 15x15 top-right circular remove badge) */}
        {imageAttachments.length > 0 && (
          <div className="flex flex-wrap items-center gap-[6px]">
            {imageAttachments.map((img) => (
              <div
                key={img.id}
                className="relative h-[48px] w-[72px] overflow-hidden rounded-[6px] border shrink-0"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-default)",
                }}
              >
                <img
                  src={img.dataUrl}
                  alt={img.name}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeAttachmentAndToken(img.id)}
                  aria-label="移除图片"
                  className="absolute right-[4px] top-[4px] flex h-[15px] w-[15px] items-center justify-center rounded-full border cursor-pointer"
                  style={{
                    backgroundColor: "rgba(12, 13, 16, 0.85)",
                    borderColor: "#3A3E49",
                    color: "var(--text-secondary)",
                  }}
                >
                  <X className="h-[8px] w-[8px]" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Rich Inline Input Field (supports inline blue URL/Doc/Screenshot tokens) */}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="笔记素材输入框"
          data-placeholder={
            supportsVision
              ? "输入内容，或粘贴链接、文档、截图…"
              : "输入内容，或粘贴链接、文档…"
          }
          onInput={syncEditorState}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          className="composer-editable min-h-[44px] max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words text-[12.5px] leading-[1.6] outline-none"
          style={{ color: "var(--text-primary)" }}
        />

        {/* Composer Divider */}
        <div
          className="h-[1px] w-full"
          style={{ backgroundColor: "var(--border-subtle)" }}
        />

        {/* Composer Toolbar (exact Crysto.pen: Left = Permission Pill only; Right = Model + Capability + Send) */}
        <div className="@container flex items-center justify-between gap-[6px] min-w-0 whitespace-nowrap">
          {/* Left: Permission Pill + Drop-up Menu */}
          <div ref={permMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setPermMenuOpen((v) => !v)}
              title={`${currentPerm.label}：${currentPerm.desc}`}
              className="flex h-[22px] items-center gap-[5px] rounded-[6px] border px-[6px] @[280px]:px-[7px] text-[10.5px] cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color:
                  writePermission === "full"
                    ? "var(--del)"
                    : "var(--text-secondary)",
              }}
            >
              {writePermission === "full" ? (
                <ShieldOff className="h-[11px] w-[11px] shrink-0" />
              ) : writePermission === "auto" ? (
                <ShieldCheck className="h-[11px] w-[11px] shrink-0" />
              ) : (
                <Shield
                  className="h-[11px] w-[11px] shrink-0"
                  style={{ color: "var(--text-tertiary)" }}
                />
              )}
              <span className="hidden @[280px]:inline">{currentPerm.label}</span>
              <ChevronUp
                className="hidden @[280px]:block h-[10px] w-[10px] shrink-0"
                style={{ color: "var(--text-tertiary)" }}
              />
            </button>

            {permMenuOpen && (
              <div
                className="absolute bottom-7 left-0 z-30 flex w-[252px] flex-col gap-1 rounded-[9px] border p-1.5"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  borderColor: "var(--border-default)",
                  boxShadow: "var(--shadow-popover)",
                }}
              >
                <div
                  className="px-2 py-1 text-[10px] font-medium"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  写入权限
                </div>
                {PERMISSION_OPTIONS.map((opt) => {
                  const active = opt.mode === writePermission;
                  const isDanger = opt.mode === "full";
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => {
                        setWritePermission(opt.mode);
                        setPermMenuOpen(false);
                      }}
                      className="flex items-start gap-2 rounded-[6px] px-2 py-1.5 text-left cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--bg-surface)"
                          : "transparent",
                      }}
                    >
                      <div className="mt-0.5 shrink-0">
                        {opt.mode === "full" ? (
                          <ShieldOff
                            className="h-3 w-3"
                            style={{ color: "var(--del)" }}
                          />
                        ) : opt.mode === "auto" ? (
                          <ShieldCheck
                            className="h-3 w-3"
                            style={{
                              color: active
                                ? "var(--accent-text)"
                                : "var(--text-tertiary)",
                            }}
                          />
                        ) : (
                          <Shield
                            className="h-3 w-3"
                            style={{
                              color: active
                                ? "var(--accent-text)"
                                : "var(--text-tertiary)",
                            }}
                          />
                        )}
                      </div>
                      <div className="flex flex-1 flex-col min-w-0">
                        <span
                          className="text-[11.5px] font-medium"
                          style={{
                            color: isDanger
                              ? "var(--del)"
                              : active
                                ? "var(--text-primary)"
                                : "var(--text-secondary)",
                          }}
                        >
                          {opt.label}
                        </span>
                        <span
                          className="text-[10px]"
                          style={{
                            color: isDanger
                              ? "#A9605F"
                              : "var(--text-tertiary)",
                          }}
                        >
                          {opt.desc}
                        </span>
                      </div>
                      {active && (
                        <Check
                          className="mt-0.5 h-[11px] w-[11px] shrink-0"
                          style={{ color: "var(--accent-text)" }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Model Switcher + Capability Capsule + Send Button */}
          <div className="flex flex-1 min-w-0 items-center justify-end gap-[5px]">
            {models.length > 0 ? (
              <ModelSelectorMenu
                open={modelMenuOpen}
                onOpenChange={setModelMenuOpen}
                trigger={
                  <button
                    type="button"
                    onClick={() => setModelMenuOpen((v) => !v)}
                    title={activeModel?.name || "选择模型"}
                    className="flex h-[22px] min-w-[68px] max-w-full items-center gap-[5px] rounded-[6px] border px-[7px] cursor-pointer transition-colors"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: modelMenuOpen
                        ? "var(--accent-line)"
                        : "var(--border-subtle)",
                    }}
                  >
                    <span
                      className="h-[6px] w-[6px] rounded-full shrink-0"
                      style={{
                        backgroundColor: supportsVision
                          ? "var(--mark-add)"
                          : "var(--mark-warn)",
                      }}
                    />
                    <span
                      className="min-w-0 max-w-[110px] truncate text-[10.5px] font-medium"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {activeModel?.name || "选择模型"}
                    </span>
                    <ChevronDown
                      className={`h-[10px] w-[10px] shrink-0 transition-transform ${
                        modelMenuOpen ? "rotate-180" : ""
                      }`}
                      style={{ color: "var(--text-tertiary)" }}
                    />
                  </button>
                }
              />
            ) : (
              <button
                type="button"
                onClick={() => setSettingsDialogOpen(true)}
                className="flex h-[22px] shrink-0 items-center gap-1 rounded-[6px] border px-[7px] text-[10.5px] cursor-pointer"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--warn)",
                }}
              >
                配置模型
              </button>
            )}

            {activeModel && (
              <span
                className="flex h-[22px] shrink-0 items-center gap-[4px] rounded-full border px-[6px] text-[10px]"
                style={{
                  borderColor: supportsVision
                    ? "var(--add-line)"
                    : "var(--border-subtle)",
                  backgroundColor: supportsVision
                    ? "var(--add-bg)"
                    : "transparent",
                  color: supportsVision ? "var(--add)" : "var(--text-tertiary)",
                }}
                title={
                  supportsVision
                    ? "多模态已启用（支持粘贴/拖入截图与图片）"
                    : "仅文本模式（当前模型不支持图片与截图）"
                }
              >
                {supportsVision ? (
                  <>
                    <Eye className="h-[9px] w-[9px] shrink-0" />
                    <span className="hidden @[340px]:inline">视觉</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-[9px] w-[9px] shrink-0" />
                    <span className="hidden @[340px]:inline">仅文本</span>
                  </>
                )}
              </span>
            )}

            {isSending ? (
              <button
                type="button"
                onClick={cancelSend}
                className="flex shrink-0 items-center gap-[5px] rounded-[9px] px-[9px] py-[5px] text-[11px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: "var(--del)" }}
              >
                <Square className="h-[10px] w-[10px] shrink-0" />
                <span>停止</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                disabled={!canSend}
                title="Enter 发送 · Shift+Enter 换行"
                className="flex shrink-0 items-center gap-[5px] rounded-[9px] border px-[9px] py-[5px] text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: "var(--accent)",
                  borderColor: "#5794FF40",
                }}
              >
                <ArrowUp className="h-[11px] w-[11px] shrink-0" />
                <span>
                  <span className="hidden @[240px]:inline">确认</span>发送
                </span>
                <span
                  className="hidden @[360px]:inline rounded-[3px] px-[3px] font-mono text-[8.5px] font-normal leading-[1.4]"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.12)",
                    color: "rgba(255, 255, 255, 0.8)",
                  }}
                >
                  ⏎
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Composer Hint (exact Crysto.pen: 9px shield + 9.5px text-tertiary) */}
      <div
        className="flex items-center gap-[5px] px-[2px] text-[9.5px]"
        style={{ color: "var(--text-tertiary)" }}
      >
        {writePermission === "full" ? (
          <ShieldOff className="h-[9px] w-[9px] shrink-0" style={{ color: "var(--del)" }} />
        ) : writePermission === "auto" ? (
          <ShieldCheck className="h-[9px] w-[9px] shrink-0" />
        ) : (
          <Shield className="h-[9px] w-[9px] shrink-0" />
        )}
        <span>{currentPerm.hint}</span>
      </div>
    </div>
  );
}
