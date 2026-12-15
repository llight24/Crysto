import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import Link from "@tiptap/extension-link";
import { Markdown } from "tiptap-markdown";
import { Bold, Code, Italic, Sparkles, Strikethrough } from "lucide-react";
import { ScrollArea } from "../ui/ScrollArea";
import { useChatStore } from "../../store/useChatStore";

interface MarkdownPreviewProps {
  content: string;
  /** Enable true Typora-style WYSIWYG editing directly on rendered Markdown */
  editable?: boolean;
  /** Called whenever markdown content changes in editable mode */
  onChange?: (nextContent: string) => void;
  /** Called on Ctrl+S / Cmd+S while editing */
  onSave?: () => void;
  /** Relative note path for quoting selected text into the AI assistant */
  sourcePath?: string;
  /** Optional callback exposing the underlying TipTap Editor instance for external toolbars */
  onEditorReady?: (editor: Editor | null) => void;
}

function splitFrontmatter(raw: string): { frontmatter: string; body: string } {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { frontmatter: "", body: normalized };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx !== -1) {
    return {
      frontmatter: normalized.slice(0, endIdx + 5),
      body: normalized.slice(endIdx + 5),
    };
  }
  if (normalized.endsWith("\n---")) {
    return { frontmatter: `${normalized}\n`, body: "" };
  }
  return { frontmatter: "", body: normalized };
}

function joinDocument(frontmatter: string, body: string): string {
  if (!frontmatter) return body;
  const fm = frontmatter.endsWith("\n") ? frontmatter : `${frontmatter}\n`;
  return body ? `${fm}\n${body}` : fm;
}

interface FloatingSelection {
  text: string;
  left: number;
  top: number;
}

export function MarkdownPreview({
  content,
  editable = false,
  onChange,
  onSave,
  sourcePath,
  onEditorReady,
}: MarkdownPreviewProps) {
  const enqueueQuote = useChatStore((s) => s.enqueueQuote);

  const { frontmatter, body } = useMemo(
    () => splitFrontmatter(content),
    [content]
  );

  const frontmatterRef = useRef(frontmatter);
  frontmatterRef.current = frontmatter;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const lastEmittedRef = useRef<string | null>(content);
  const containerRef = useRef<HTMLDivElement>(null);

  // Floating selection toolbar ("Add to AI Assistant" + quick inline formatting)
  const [selectionPop, setSelectionPop] = useState<FloatingSelection | null>(
    null
  );
  const [popMounted, setPopMounted] = useState(false);
  const [popVisible, setPopVisible] = useState(false);
  const popTimerRef = useRef<number | null>(null);

  const updateSelectionPopover = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionPop(null);
      return;
    }

    const text = sel.toString().trim();
    if (!text) {
      setSelectionPop(null);
      return;
    }

    const anchorNode = sel.anchorNode;
    const focusNode = sel.focusNode;
    if (
      !anchorNode ||
      !focusNode ||
      !container.contains(anchorNode) ||
      !container.contains(focusNode)
    ) {
      setSelectionPop(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionPop(null);
      return;
    }

    const popW = editable ? 240 : 142;
    const left = Math.max(
      8,
      Math.min(
        window.innerWidth - popW - 8,
        rect.left + rect.width / 2 - popW / 2
      )
    );
    const top = Math.max(8, rect.top - 40);
    setSelectionPop({
      text,
      left: Math.round(left),
      top: Math.round(top),
    });
  }, [editable]);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3, 4, 5, 6] },
          codeBlock: {
            HTMLAttributes: { class: "crysto-code-block" },
          },
        }),
        Placeholder.configure({
          placeholder: editable
            ? "直接在此输入，支持 # 标题、- 列表、> 引用、**加粗**、``` 代码块…"
            : "（空文件）",
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Table.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
        Link.configure({
          openOnClick: false,
          autolink: true,
        }),
        Markdown.configure({
          html: false,
          tightLists: true,
          bulletListMarker: "-",
          transformPastedText: true,
          transformCopiedText: true,
        }),
      ],
      content: body,
      editable,
      editorProps: {
        attributes: {
          class: "md-preview crysto-wysiwyg outline-none",
          spellcheck: "false",
        },
        handleKeyDown: (_view, event) => {
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "s"
          ) {
            event.preventDefault();
            onSaveRef.current?.();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: ed }) => {
        const mdStorage = (
          ed.storage as unknown as {
            markdown?: { getMarkdown: () => string };
          }
        ).markdown;
        if (!mdStorage) return;
        const mdBody = mdStorage.getMarkdown();
        const full = joinDocument(frontmatterRef.current, mdBody);
        lastEmittedRef.current = full;
        onChangeRef.current?.(full);
      },
      onSelectionUpdate: () => {
        window.requestAnimationFrame(updateSelectionPopover);
      },
    },
    []
  );

  // Expose editor instance to external formatting toolbars (Crysto 2.0 Vault toolbar)
  useEffect(() => {
    onEditorReady?.(editor ?? null);
    return () => {
      onEditorReady?.(null);
    };
  }, [editor, onEditorReady]);

  // Sync editable prop changes
  useEffect(() => {
    if (!editor) return;
    if (editor.isEditable !== editable) {
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  // Sync external content changes (note switch / source view edit / AI apply)
  useEffect(() => {
    if (!editor) return;
    if (lastEmittedRef.current === content) return;
    lastEmittedRef.current = content;
    editor.commands.setContent(body, false);
    setSelectionPop(null);
  }, [editor, content, body]);

  // Smooth mount/unmount lifecycle for the floating selection popover
  useEffect(() => {
    if (popTimerRef.current !== null) {
      window.clearTimeout(popTimerRef.current);
      popTimerRef.current = null;
    }
    if (selectionPop) {
      setPopMounted(true);
      const raf = window.requestAnimationFrame(() => setPopVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }
    setPopVisible(false);
    popTimerRef.current = window.setTimeout(() => {
      setPopMounted(false);
      popTimerRef.current = null;
    }, 150);
    return () => {
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
      }
    };
  }, [selectionPop]);

  useEffect(() => {
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectionPop(null);
      }
    };
    const onScroll = () => setSelectionPop(null);
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  const handleSendQuoteToAI = () => {
    if (!selectionPop) return;
    enqueueQuote(selectionPop.text, sourcePath);
    window.getSelection()?.removeAllRanges();
    setSelectionPop(null);
  };

  return (
    <ScrollArea className="h-full w-full" viewportClassName="px-6 py-5">
      <div
        ref={containerRef}
        onMouseUp={() => window.requestAnimationFrame(updateSelectionPopover)}
        onKeyUp={() => window.requestAnimationFrame(updateSelectionPopover)}
        onClick={(e) => {
          if (editable && editor && e.target === e.currentTarget) {
            editor.commands.focus("end");
          }
        }}
        className="mx-auto max-w-3xl min-h-full pb-28 cursor-text"
      >
        <EditorContent editor={editor} />
      </div>

      {/* Floating Selection Popover: Quick format + Add selected text to AI Assistant */}
      {popMounted &&
        selectionPop &&
        createPortal(
          <div
            data-side="up"
            data-state={popVisible ? "open" : "closed"}
            onMouseDown={(e) => e.preventDefault()}
            className="crysto-popover fixed z-50 flex items-center gap-[2px] rounded-[8px] border p-[3px] select-none"
            style={{
              left: `${selectionPop.left}px`,
              top: `${selectionPop.top}px`,
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-default)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {editable && editor && (
              <>
                <button
                  type="button"
                  title="加粗 (Ctrl+B)"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: editor.isActive("bold")
                      ? "var(--bg-surface)"
                      : undefined,
                    color: editor.isActive("bold")
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  <Bold className="h-[11px] w-[11px]" />
                </button>
                <button
                  type="button"
                  title="斜体 (Ctrl+I)"
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                  className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: editor.isActive("italic")
                      ? "var(--bg-surface)"
                      : undefined,
                    color: editor.isActive("italic")
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  <Italic className="h-[11px] w-[11px]" />
                </button>
                <button
                  type="button"
                  title="删除线"
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                  className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: editor.isActive("strike")
                      ? "var(--bg-surface)"
                      : undefined,
                    color: editor.isActive("strike")
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  <Strikethrough className="h-[11px] w-[11px]" />
                </button>
                <button
                  type="button"
                  title="行内代码"
                  onClick={() => editor.chain().focus().toggleCode().run()}
                  className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: editor.isActive("code")
                      ? "var(--bg-surface)"
                      : undefined,
                    color: editor.isActive("code")
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  <Code className="h-[11px] w-[11px]" />
                </button>

                <span
                  className="mx-[2px] h-[14px] w-[1px]"
                  style={{ backgroundColor: "var(--border-subtle)" }}
                />
              </>
            )}

            <button
              type="button"
              onClick={handleSendQuoteToAI}
              className="flex h-[24px] items-center gap-[5px] rounded-[5px] px-[8px] text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--accent-soft)] whitespace-nowrap"
              style={{ color: "var(--accent-text)" }}
            >
              <Sparkles className="h-[11px] w-[11px] shrink-0" />
              <span>加入 AI 助手</span>
            </button>
          </div>,
          document.body
        )}
    </ScrollArea>
  );
}
