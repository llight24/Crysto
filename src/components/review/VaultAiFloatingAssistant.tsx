import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  Check,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { ModelSelectorMenu } from "../chat/ModelSelectorMenu";
import {
  PERMISSION_OPTIONS,
  WritePermissionMenu,
} from "../chat/WritePermissionMenu";

const SIZE_STORAGE_KEY = "crysto:vault-ai-size";
const MIN_WIDTH = 360;
const MAX_WIDTH = 760;
const DEFAULT_WIDTH = 420;
const MIN_HEIGHT = 320;
const MAX_HEIGHT = 760;
const DEFAULT_HEIGHT = 460;

type ResizeEdge = "n" | "w" | "nw";

function loadSavedSize(): { width: number; height: number } {
  try {
    const raw = localStorage.getItem(SIZE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ width: number; height: number }>;
      const w = Number(parsed.width);
      const h = Number(parsed.height);
      if (Number.isFinite(w) && Number.isFinite(h)) {
        return {
          width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w))),
          height: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(h))),
        };
      }
    }
  } catch {
    // ignore
  }
  return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
}

export function VaultAiFloatingAssistant() {
  const {
    messages,
    isSending,
    progressText,
    createConversation,
    sendMessage,
    cancelSend,
  } = useChatStore();
  const { selectedNotePath, selectedNoteContent, setSelectedNoteContent } =
    useVaultStore();
  const {
    models,
    writePermission,
    getActiveModel,
    setSettingsDialogOpen,
  } = useSettingsStore();

  const [open, setOpen] = useState(false);
  const [permMenuOpen, setPermMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [inputText, setInputText] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const [popoverSize, setPopoverSize] = useState<{ width: number; height: number }>(
    loadSavedSize
  );
  const [resizingEdge, setResizingEdge] = useState<ResizeEdge | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const popoverSizeRef = useRef(popoverSize);
  popoverSizeRef.current = popoverSize;

  const getClampedSize = useCallback((width: number, height: number) => {
    const parent = containerRef.current?.offsetParent as HTMLElement | null;
    const availW = parent ? parent.clientWidth - 48 : window.innerWidth - 64;
    const availH = parent ? parent.clientHeight - 132 : window.innerHeight - 180;
    const maxW = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, availW));
    const maxH = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, availH));
    return {
      width: Math.round(Math.min(maxW, Math.max(MIN_WIDTH, width))),
      height: Math.round(Math.min(maxH, Math.max(MIN_HEIGHT, height))),
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const syncToBounds = () => {
      setPopoverSize((prev) => {
        const clamped = getClampedSize(prev.width, prev.height);
        return clamped.width === prev.width && clamped.height === prev.height
          ? prev
          : clamped;
      });
    };
    syncToBounds();
    window.addEventListener("resize", syncToBounds);
    return () => window.removeEventListener("resize", syncToBounds);
  }, [open, getClampedSize]);

  const startResize = (edge: ResizeEdge, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = popoverSizeRef.current.width;
    const startH = popoverSizeRef.current.height;
    setResizingEdge(edge);

    const prevCursor = document.body.style.cursor;
    document.body.style.cursor =
      edge === "nw" ? "nwse-resize" : edge === "n" ? "ns-resize" : "ew-resize";

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      // Anchored bottom-right: dragging left (-dx) widens, dragging up (-dy) heightens
      const nextW = edge === "w" || edge === "nw" ? startW - dx : startW;
      const nextH = edge === "n" || edge === "nw" ? startH - dy : startH;
      setPopoverSize(getClampedSize(nextW, nextH));
    };

    const onUp = () => {
      setResizingEdge(null);
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        localStorage.setItem(
          SIZE_STORAGE_KEY,
          JSON.stringify(popoverSizeRef.current)
        );
      } catch {
        // ignore
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const resetPopoverSize = () => {
    const next = getClampedSize(DEFAULT_WIDTH, DEFAULT_HEIGHT);
    setPopoverSize(next);
    try {
      localStorage.setItem(SIZE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const activeModel = getActiveModel();
  const currentPerm =
    PERMISSION_OPTIONS.find((p) => p.mode === writePermission) ??
    PERMISSION_OPTIONS[0];

  useLayoutEffect(() => {
    if (!open || !bodyRef.current) return;
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [open, messages.length, isSending]);

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        window.requestAnimationFrame(() => inputRef.current?.focus());
      } else {
        setPermMenuOpen(false);
        setModelMenuOpen(false);
      }
      return next;
    });
  };

  const handleSend = async (overrideText?: string) => {
    const raw = (overrideText ?? inputText).trim();
    if (!raw || isSending) return;
    if (!overrideText) setInputText("");

    const prompt =
      selectedNotePath && !raw.includes(selectedNotePath)
        ? `针对当前笔记「${selectedNotePath}」：${raw}`
        : raw;
    await sendMessage(prompt, []);
  };

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleInsertIntoNote = (id: string, content: string) => {
    if (!selectedNotePath || !content.trim()) return;
    const base = selectedNoteContent.trimEnd();
    const next = base ? `${base}\n\n${content.trim()}\n` : `${content.trim()}\n`;
    setSelectedNoteContent(next);
    setInsertedId(id);
    window.setTimeout(() => setInsertedId(null), 1600);
  };

  const handleRegenerate = async () => {
    if (isSending) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user" && messages[i].content.trim()) {
        await sendMessage(messages[i].content, messages[i].attachments);
        return;
      }
    }
  };

  const quickPrompts = selectedNotePath
    ? ["帮我总结这篇笔记", "润色并优化排版结构", "补充关键要点"]
    : ["帮我整理知识库笔记"];

  return (
    <div
      ref={containerRef}
      id="vault-ai-assistant"
      className="pointer-events-none absolute right-[28px] bottom-[56px] z-30 flex max-w-[calc(100%-32px)] flex-col items-end gap-[10px]"
    >
      {/* Expanded Floating AI Mini-Window (resizable from top, left, and top-left corner) */}
      {open && (
        <section
          id="vault-ai-popover"
          aria-label="Crysto AI 悬浮窗"
          className="crysto-menu pointer-events-auto relative flex flex-col overflow-hidden rounded-[24px] border"
          style={{
            width: `${popoverSize.width}px`,
            height: `${popoverSize.height}px`,
            backgroundColor: "var(--bg-elevated)",
            borderColor: resizingEdge ? "var(--accent)" : "var(--border-default)",
            boxShadow: "var(--shadow-dialog)",
          }}
        >
          {/* Resize Handle: Top Edge */}
          <div
            onPointerDown={(e) => startResize("n", e)}
            onDoubleClick={resetPopoverSize}
            title="拖动调整高度（双击恢复默认尺寸）"
            className="absolute top-0 left-[18px] right-[18px] z-20 h-[6px] cursor-ns-resize"
          />

          {/* Resize Handle: Left Edge */}
          <div
            onPointerDown={(e) => startResize("w", e)}
            onDoubleClick={resetPopoverSize}
            title="拖动调整宽度（双击恢复默认尺寸）"
            className="absolute left-0 top-[18px] bottom-[18px] z-20 w-[6px] cursor-ew-resize"
          />

          {/* Resize Handle: Top-Left Corner */}
          <div
            onPointerDown={(e) => startResize("nw", e)}
            onDoubleClick={resetPopoverSize}
            title="拖动调整宽度与高度（双击恢复默认尺寸）"
            className="group absolute top-0 left-0 z-30 flex h-[20px] w-[20px] items-start justify-start p-[7px] cursor-nwse-resize"
          >
            <span
              className="h-[8px] w-[8px] rounded-tl-[4px] border-t-2 border-l-2 transition-opacity"
              style={{
                borderColor: resizingEdge
                  ? "var(--accent)"
                  : "var(--border-strong)",
                opacity: resizingEdge ? 0.95 : 0.45,
              }}
            />
          </div>

          {/* Top Minimal Controls: New Chat + Close */}
          <div className="flex shrink-0 items-center justify-end gap-[6px] px-[16px] pt-[14px] pb-[6px]">
            <button
              type="button"
              onClick={() => void createConversation()}
              aria-label="新建对话"
              title="新建对话"
              className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <MessageSquarePlus className="h-[16px] w-[16px]" aria-hidden="true" />
            </button>
            <span
              className="h-[16px] w-[1px]"
              style={{ backgroundColor: "var(--border-default)" }}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => {
                setPermMenuOpen(false);
                setModelMenuOpen(false);
                setOpen(false);
              }}
              aria-label="收起 AI 悬浮窗"
              title="关闭"
              className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-full cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
            >
              <X className="h-[16px] w-[16px]" aria-hidden="true" />
            </button>
          </div>

          {/* Conversation Body */}
          <div
            ref={bodyRef}
            className="flex flex-1 min-h-0 flex-col gap-[16px] overflow-y-auto px-[20px] py-[8px]"
          >
            {messages.length === 0 && !isSending ? (
              <div className="flex flex-col gap-[10px] py-[8px]">
                <span
                  className="text-[13px] leading-[20px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {selectedNotePath
                    ? `已关联当前笔记「${selectedNotePath}」，可以直接提问、总结或润色。`
                    : "选择一篇笔记或直接输入指令，让 Crysto AI 协助你整理内容。"}
                </span>
                <div className="flex flex-wrap gap-[6px]">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void handleSend(p)}
                      className="rounded-full border px-[12px] py-[5px] text-[12px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: "var(--bg-panel)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.slice(-8).map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div
                      key={msg.id}
                      className="self-end max-w-[85%] rounded-[20px] px-[16px] py-[10px]"
                      style={{
                        backgroundColor: "var(--bg-panel)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <p className="m-0 whitespace-pre-wrap break-words text-[14px] leading-[22px]">
                        {msg.content}
                      </p>
                    </div>
                  );
                }
                return (
                  <div key={msg.id} className="flex flex-col gap-[8px]">
                    <div
                      className="md-preview break-words text-[14px] leading-[22px]"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>

                    {/* Action Buttons Row: 复制、插入、重新生成 */}
                    <div
                      className="flex items-center gap-[4px] pt-[2px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-[4px] rounded-[10px] px-[8px] py-[4px] text-[11px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        {copiedId === msg.id ? (
                          <Check
                            className="h-[13px] w-[13px]"
                            style={{ color: "var(--add-text)" }}
                          />
                        ) : (
                          <Copy className="h-[13px] w-[13px]" />
                        )}
                        <span>{copiedId === msg.id ? "已复制" : "复制"}</span>
                      </button>

                      {selectedNotePath && (
                        <button
                          type="button"
                          onClick={() =>
                            handleInsertIntoNote(msg.id, msg.content)
                          }
                          className="inline-flex items-center gap-[4px] rounded-[10px] px-[8px] py-[4px] text-[11px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--accent-text)]"
                        >
                          {insertedId === msg.id ? (
                            <Check
                              className="h-[13px] w-[13px]"
                              style={{ color: "var(--add-text)" }}
                            />
                          ) : (
                            <FilePlus2 className="h-[13px] w-[13px]" />
                          )}
                          <span>
                            {insertedId === msg.id ? "已插入" : "插入"}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => void handleRegenerate()}
                        className="inline-flex items-center gap-[4px] rounded-[10px] px-[8px] py-[4px] text-[11px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
                      >
                        <RefreshCw className="h-[13px] w-[13px]" />
                        <span>重新生成</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            {isSending && (
              <div
                className="flex items-center gap-[8px] text-[12px]"
                style={{ color: "var(--text-secondary)" }}
              >
                <Loader2
                  className="h-[14px] w-[14px] animate-spin"
                  style={{ color: "var(--accent)" }}
                />
                <span>{progressText || "AI 正在思考…"}</span>
              </div>
            )}
          </div>

          {/* Rounded Composer Box */}
          <div className="shrink-0 px-[16px] pt-[12px] pb-0">
            <div
              className="flex flex-col gap-[8px] rounded-[20px] border p-[10px] transition-colors focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-default)",
                boxShadow: "var(--shadow-island)",
              }}
            >
              <textarea
                ref={inputRef}
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                aria-label="输入 AI 指令"
                placeholder={
                  selectedNotePath
                    ? `对「${selectedNotePath.split("/").pop()}」提问或下达整理指令…`
                    : "输入 AI 指令…"
                }
                className="w-full resize-none border-0 bg-transparent p-[2px] text-[14px] leading-[22px] outline-none"
                style={{ color: "var(--text-primary)" }}
              />

              {/* Bottom Controls Bar */}
              <div
                className="flex items-center justify-between gap-[6px] border-t pt-[6px]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <WritePermissionMenu
                  open={permMenuOpen}
                  onOpenChange={(next) => {
                    setPermMenuOpen(next);
                    if (next) setModelMenuOpen(false);
                  }}
                  trigger={
                    <button
                      type="button"
                      onClick={() => {
                        setPermMenuOpen((v) => !v);
                        setModelMenuOpen(false);
                      }}
                      title={`${currentPerm.label}：${currentPerm.desc}`}
                      className="inline-flex shrink-0 items-center gap-[4px] rounded-full border px-[9px] py-[4px] text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor:
                          writePermission === "full"
                            ? "var(--del-bg)"
                            : permMenuOpen
                              ? "var(--mod-bg)"
                              : "var(--bg-surface)",
                        borderColor:
                          writePermission === "full"
                            ? "var(--del-line)"
                            : permMenuOpen
                              ? "var(--accent-line)"
                              : "var(--border-default)",
                        color:
                          writePermission === "full"
                            ? "var(--del-text)"
                            : permMenuOpen
                              ? "var(--accent-text)"
                              : "var(--text-primary)",
                      }}
                    >
                      {writePermission === "full" ? (
                        <ShieldOff
                          className="h-[12px] w-[12px] shrink-0"
                          style={{ color: "var(--del-text)" }}
                        />
                      ) : writePermission === "auto" ? (
                        <ShieldCheck
                          className="h-[12px] w-[12px] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                      ) : (
                        <Shield
                          className="h-[12px] w-[12px] shrink-0"
                          style={{ color: "var(--text-secondary)" }}
                        />
                      )}
                      <span>{currentPerm.label}</span>
                      <ChevronUp
                        className={`h-[10px] w-[10px] shrink-0 transition-transform ${
                          permMenuOpen ? "rotate-180" : ""
                        }`}
                        style={{ color: "var(--text-tertiary)" }}
                      />
                    </button>
                  }
                />

                <div className="flex min-w-0 shrink items-center gap-[5px]">
                  {models.length > 0 ? (
                    <ModelSelectorMenu
                      open={modelMenuOpen}
                      onOpenChange={(next) => {
                        setModelMenuOpen(next);
                        if (next) setPermMenuOpen(false);
                      }}
                      trigger={
                        <button
                          type="button"
                          onClick={() => {
                            setModelMenuOpen((v) => !v);
                            setPermMenuOpen(false);
                          }}
                          title={activeModel?.modelId || activeModel?.name || "选择模型"}
                          className="inline-flex max-w-[126px] items-center gap-[5px] rounded-full border px-[8px] py-[4px] font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: modelMenuOpen
                              ? "var(--accent-line)"
                              : "var(--border-default)",
                            color: "var(--text-primary)",
                          }}
                        >
                          <span
                            className="h-[6px] w-[6px] shrink-0 rounded-full"
                            style={{
                              backgroundColor: activeModel?.capabilities.vision
                                ? "var(--mark-add)"
                                : "var(--mark-warn)",
                            }}
                          />
                          <span className="truncate">
                            {activeModel?.modelId || activeModel?.name || "选择模型"}
                          </span>
                          <ChevronUp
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
                      className="inline-flex shrink-0 items-center gap-[5px] rounded-full border px-[8px] py-[4px] text-[11px] whitespace-nowrap cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--warn-text)",
                      }}
                    >
                      配置模型
                    </button>
                  )}

                  <span
                    className="inline-flex shrink-0 items-center gap-[4px] rounded-full border px-[8px] py-[4px] text-[11px] whitespace-nowrap"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {activeModel?.capabilities.vision ? (
                      <>
                        <Eye className="h-[12px] w-[12px]" />
                        <span>视觉</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-[12px] w-[12px]" />
                        <span>仅文本</span>
                      </>
                    )}
                  </span>

                  {isSending ? (
                    <button
                      type="button"
                      onClick={cancelSend}
                      className="inline-flex shrink-0 items-center gap-[4px] rounded-[12px] px-[10px] py-[5px] text-[11px] font-medium text-white cursor-pointer"
                      style={{ backgroundColor: "var(--mark-del)" }}
                    >
                      <Square className="h-[11px] w-[11px] fill-current" />
                      <span>停止</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!inputText.trim()}
                      onClick={() => void handleSend()}
                      className="inline-flex shrink-0 items-center gap-[4px] rounded-[12px] px-[10px] py-[5px] text-[11px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-45"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      <ArrowUp className="h-[13px] w-[13px]" />
                      <span>发送</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Disclaimer */}
          <div className="shrink-0 pt-[4px] pb-[10px] text-center">
            <span
              className="text-[11px] leading-[16px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              内容由AI生成，仅供参考
            </span>
          </div>
        </section>
      )}

      {/* Floating Solid Blue AI Icon Button (exact Stitch 02_vault_reader_ai_fab) */}
      <button
        id="vault-ai-fab"
        type="button"
        onClick={handleToggleOpen}
        aria-label="打开或收起 AI 助手"
        aria-expanded={open}
        aria-controls="vault-ai-popover"
        className="pointer-events-auto inline-flex h-[48px] w-[48px] items-center justify-center rounded-full text-white cursor-pointer transition-transform hover:scale-105 active:scale-95"
        style={{
          backgroundColor: "var(--accent)",
          boxShadow: "var(--shadow-dialog)",
        }}
      >
        <Sparkles className="h-[22px] w-[22px]" aria-hidden="true" />
      </button>
    </div>
  );
}
