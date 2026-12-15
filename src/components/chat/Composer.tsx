import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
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
import { tauriApi } from "../../services/tauriApi";
import { useChatStore } from "../../store/useChatStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { ModelSelectorMenu } from "./ModelSelectorMenu";
import {
  PERMISSION_OPTIONS,
  WritePermissionMenu,
} from "./WritePermissionMenu";

const SINGLE_URL_REGEX = /^https?:\/\/[^\s<>()]+$/i;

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
  const screenshotCounterRef = useRef(0);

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
      className="flex flex-col gap-[6px] px-[16px] pt-[6px] pb-[14px] shrink-0"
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

      {/* Floating Bottom Prompt Composer Card (Stitch v2.0: rounded-xl shadow-composer focus-within:border-primary) */}
      <div
        className="flex flex-col gap-[10px] rounded-[18px] border px-[16px] py-[13px] transition-colors focus-within:border-[var(--accent)]"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-default)",
          boxShadow: "var(--shadow-composer)",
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
          <WritePermissionMenu
            open={permMenuOpen}
            onOpenChange={setPermMenuOpen}
            trigger={
              <button
                type="button"
                onClick={() => setPermMenuOpen((v) => !v)}
                title={`${currentPerm.label}：${currentPerm.desc}`}
                className="flex h-[26px] items-center gap-[5px] rounded-full border px-[10px] text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor:
                    writePermission === "full"
                      ? "var(--del-bg)"
                      : "var(--mod-bg)",
                  borderColor:
                    writePermission === "full"
                      ? "var(--del-line)"
                      : permMenuOpen
                        ? "var(--accent-line)"
                        : "transparent",
                  color:
                    writePermission === "full"
                      ? "var(--del-text)"
                      : "var(--accent-text)",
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
                <span className="hidden @[280px]:inline">
                  {currentPerm.label}
                </span>
                <ChevronUp
                  className={`hidden @[280px]:block h-[10px] w-[10px] shrink-0 transition-transform ${
                    permMenuOpen ? "rotate-180" : ""
                  }`}
                  style={{ color: "var(--text-tertiary)" }}
                />
              </button>
            }
          />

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
                className="flex h-[28px] shrink-0 items-center gap-[5px] rounded-[10px] px-[12px] text-[12px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: "var(--accent)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                <ArrowUp className="h-[12px] w-[12px] shrink-0" />
                <span>发送</span>
                <span
                  className="hidden @[340px]:inline rounded-[4px] px-[4px] font-mono text-[10px] font-normal leading-[1.4]"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.16)",
                    color: "rgba(255, 255, 255, 0.9)",
                  }}
                >
                  ⏎
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
