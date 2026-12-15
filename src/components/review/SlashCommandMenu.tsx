import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import {
  AlignLeft,
  Bold,
  CheckSquare,
  Code,
  Italic,
  Link2,
  List,
  Quote,
  Sparkles,
  Type,
} from "lucide-react";

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  shortcut: string;
  keywords: string;
  group: "blocks" | "ai";
  highlight?: boolean;
  icon: typeof AlignLeft;
  run: (editor: Editor, helpers: SlashCommandHelpers) => void;
}

export interface SlashCommandHelpers {
  onAiAssist?: () => void;
}

export const SLASH_QUICK_COMMANDS: Array<{
  id: string;
  title: string;
  ariaLabel: string;
  text?: string;
  icon?: typeof Bold;
  accent?: boolean;
  run: (editor: Editor, helpers: SlashCommandHelpers) => void;
}> = [
  {
    id: "h1",
    title: "一级标题 (#)",
    ariaLabel: "一级标题",
    text: "H1",
    run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: "h2",
    title: "二级标题 (##)",
    ariaLabel: "二级标题",
    text: "H2",
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: "h3",
    title: "三级标题 (###)",
    ariaLabel: "三级标题",
    text: "H3",
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: "paragraph",
    title: "正文段落",
    ariaLabel: "正文段落",
    icon: Type,
    run: (e) => e.chain().focus().setParagraph().run(),
  },
  {
    id: "bold",
    title: "加粗",
    ariaLabel: "加粗",
    icon: Bold,
    run: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    id: "italic",
    title: "斜体",
    ariaLabel: "斜体",
    icon: Italic,
    run: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    id: "bullet",
    title: "项目列表 (-)",
    ariaLabel: "项目列表",
    icon: List,
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: "todo",
    title: "待办清单 ([])",
    ariaLabel: "待办清单",
    icon: CheckSquare,
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    id: "quote",
    title: "引用块 (>)",
    ariaLabel: "引用块",
    icon: Quote,
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "code",
    title: "代码块 (```)",
    ariaLabel: "代码块",
    icon: Code,
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "wikilink",
    title: "双向链接 ([[)",
    ariaLabel: "双向链接",
    icon: Link2,
    run: (e) => e.chain().focus().insertContent("[[").run(),
  },
  {
    id: "ai",
    title: "AI 续写或整理 (/ai)",
    ariaLabel: "AI 续写或整理",
    icon: Sparkles,
    accent: true,
    run: (_e, h) => h.onAiAssist?.(),
  },
];

export const SLASH_LIST_COMMANDS: SlashCommandItem[] = [
  {
    id: "paragraph",
    label: "正文段落",
    description: "标准纯文本段落",
    shortcut: "p",
    keywords: "text 正文 paragraph 段落 p",
    group: "blocks",
    icon: AlignLeft,
    run: (e) => e.chain().focus().setParagraph().run(),
  },
  {
    id: "bullet",
    label: "项目列表",
    description: "无序要点列表",
    shortcut: "-",
    keywords: "list 列表 bullet 无序列表 ul -",
    group: "blocks",
    icon: List,
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: "todo",
    label: "待办清单",
    description: "可勾选任务项",
    shortcut: "[]",
    keywords: "todo 待办 checkbox 任务 task []",
    group: "blocks",
    icon: CheckSquare,
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    id: "quote",
    label: "引用块",
    description: "高亮摘录或备注",
    shortcut: ">",
    keywords: "quote 引用 callout blockquote >",
    group: "blocks",
    icon: Quote,
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "ai",
    label: "AI 续写或整理",
    description: "基于当前笔记生成",
    shortcut: "/ai",
    keywords: "ai 续写 整理 crysto 助手",
    group: "ai",
    highlight: true,
    icon: Sparkles,
    run: (_e, h) => h.onAiAssist?.(),
  },
  {
    id: "code",
    label: "代码块",
    description: "语法高亮代码片段",
    shortcut: "```",
    keywords: "code 代码块 snippet rust ts js ```",
    group: "ai",
    icon: Code,
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "wikilink",
    label: "双向链接",
    description: "引用本地笔记库文档",
    shortcut: "[[",
    keywords: "link 双向链接 wiki 关联 [[",
    group: "ai",
    icon: Link2,
    run: (e) => e.chain().focus().insertContent("[[").run(),
  },
];

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_LIST_COMMANDS;
  return SLASH_LIST_COMMANDS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keywords.toLowerCase().includes(q)
  );
}

interface SlashCommandMenuProps {
  open: boolean;
  left: number;
  top: number;
  query: string;
  items: SlashCommandItem[];
  activeIndex: number;
  onHoverIndex: (idx: number) => void;
  onExecuteQuick: (
    cmd: (typeof SLASH_QUICK_COMMANDS)[number]
  ) => void;
  onExecuteItem: (item: SlashCommandItem) => void;
}

export function SlashCommandMenu({
  open,
  left,
  top,
  query,
  items,
  activeIndex,
  onHoverIndex,
  onExecuteQuick,
  onExecuteItem,
}: SlashCommandMenuProps) {
  if (!open) return null;

  const blockItems = items.filter((i) => i.group === "blocks");
  const aiItems = items.filter((i) => i.group === "ai");

  return createPortal(
    <div
      role="listbox"
      aria-label="插入块命令面板"
      onMouseDown={(e) => e.preventDefault()}
      className="crysto-menu fixed z-50 w-[320px] overflow-hidden rounded-[20px] border select-none"
      style={{
        left: `${left}px`,
        top: `${top}px`,
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-default)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      {/* Unified Two-Row Quick Command Grid (exact Stitch 02_vault_reader_latest) */}
      {!query.trim() && (
        <div
          role="group"
          aria-label="快捷标题与常用命令"
          className="grid grid-cols-6 gap-[4px] border-b p-[10px]"
          style={{ borderColor: "var(--border-default)" }}
        >
          {SLASH_QUICK_COMMANDS.map((cmd, i) => {
            const Icon = cmd.icon;
            const isFirst = i === 0;
            return (
              <button
                key={cmd.id}
                type="button"
                title={cmd.title}
                aria-label={cmd.ariaLabel}
                onClick={() => onExecuteQuick(cmd)}
                className="flex h-[28px] items-center justify-center rounded-[10px] font-mono text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: isFirst ? "var(--mod-bg)" : "transparent",
                  color: cmd.accent
                    ? "var(--accent)"
                    : isFirst
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                }}
              >
                {cmd.text ? (
                  cmd.text
                ) : Icon ? (
                  <Icon className="h-[15px] w-[15px]" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      {/* Scrollable All Block Commands List */}
      <div className="max-h-[248px] overflow-y-auto p-[6px] flex flex-col gap-[4px]">
        {items.length === 0 ? (
          <div
            className="px-[12px] py-[18px] text-center text-[12px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            未找到匹配「{query}」的命令
          </div>
        ) : (
          <>
            {blockItems.length > 0 && (
              <>
                <div className="px-[14px] py-[4px] shrink-0">
                  <span
                    className="text-[11px] leading-[16px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    全部块命令
                  </span>
                </div>
                {blockItems.map((item) => {
                  const globalIdx = items.indexOf(item);
                  const active = globalIdx === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => onHoverIndex(globalIdx)}
                      onClick={() => onExecuteItem(item)}
                      className="flex w-full shrink-0 items-center justify-between gap-[10px] rounded-[12px] px-[14px] py-[8px] text-left cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--mod-bg)"
                          : "transparent",
                        color: "var(--text-primary)",
                      }}
                    >
                      <span className="inline-flex min-w-0 items-center gap-[10px]">
                        <span
                          className="inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[10px] border"
                          style={{
                            backgroundColor: active
                              ? "var(--bg-surface)"
                              : "var(--bg-panel)",
                            borderColor: active
                              ? "var(--border-default)"
                              : "var(--border-subtle)",
                            color: active
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                          }}
                        >
                          <Icon
                            className="h-[15px] w-[15px]"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-[13px] leading-[18px] font-medium">
                            {item.label}
                          </span>
                          <span
                            className="truncate text-[11px] leading-[16px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {item.description}
                          </span>
                        </span>
                      </span>
                      <span
                        className="shrink-0 font-mono text-[11px] leading-[16px] font-medium"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {item.shortcut}
                      </span>
                    </button>
                  );
                })}
              </>
            )}

            {blockItems.length > 0 && aiItems.length > 0 && (
              <div
                className="my-[4px] border-t shrink-0"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            )}

            {aiItems.length > 0 && (
              <>
                <div className="px-[14px] py-[4px] shrink-0">
                  <span
                    className="text-[11px] leading-[16px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    AI 与知识库
                  </span>
                </div>
                {aiItems.map((item) => {
                  const globalIdx = items.indexOf(item);
                  const active = globalIdx === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => onHoverIndex(globalIdx)}
                      onClick={() => onExecuteItem(item)}
                      className="flex w-full shrink-0 items-center justify-between gap-[10px] rounded-[12px] px-[14px] py-[8px] text-left cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--mod-bg)"
                          : "transparent",
                        color: "var(--text-primary)",
                      }}
                    >
                      <span className="inline-flex min-w-0 items-center gap-[10px]">
                        <span
                          className="inline-flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[10px] border"
                          style={{
                            backgroundColor: item.highlight
                              ? "var(--mod-bg)"
                              : active
                                ? "var(--bg-surface)"
                                : "var(--bg-panel)",
                            borderColor: item.highlight
                              ? "var(--accent-line)"
                              : active
                                ? "var(--border-default)"
                                : "var(--border-subtle)",
                            color: item.highlight
                              ? "var(--accent)"
                              : active
                                ? "var(--accent)"
                                : "var(--text-secondary)",
                          }}
                        >
                          <Icon
                            className="h-[15px] w-[15px]"
                            aria-hidden="true"
                          />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-[13px] leading-[18px] font-medium">
                            {item.label}
                          </span>
                          <span
                            className="truncate text-[11px] leading-[16px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {item.description}
                          </span>
                        </span>
                      </span>
                      <span
                        className="shrink-0 font-mono text-[11px] leading-[16px] font-medium"
                        style={{
                          color: item.highlight
                            ? "var(--accent-text)"
                            : "var(--text-tertiary)",
                        }}
                      >
                        {item.shortcut}
                      </span>
                    </button>
                  );
                })}
              </>
            )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
