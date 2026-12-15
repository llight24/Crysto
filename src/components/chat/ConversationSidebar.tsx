import { useMemo, useState } from "react";
import {
  ChevronDown,
  Folder,
  History,
  Layers,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { FileNode } from "../../types/vault";
import { ScrollArea } from "../ui/ScrollArea";
import { VaultMenu } from "./VaultMenu";

function countMarkdownFiles(nodes: FileNode[]): number {
  let count = 0;
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) count += countMarkdownFiles(n.children);
    } else {
      count += 1;
    }
  }
  return count;
}

export function ConversationSidebar({
  width = 216,
  floating = false,
}: {
  width?: number;
  floating?: boolean;
}) {
  const {
    conversations,
    activeConversationId,
    createConversation,
    selectConversation,
    deleteConversation,
  } = useChatStore();
  const { fileTree, gitStatus, gitCommits, setActiveRightMode } =
    useVaultStore();
  const { settings, savedVaults } = useSettingsStore();
  const [vaultMenuOpen, setVaultMenuOpen] = useState(false);

  const noteCount = useMemo(() => countMarkdownFiles(fileTree), [fileTree]);

  const { todayConvs, earlierConvs } = useMemo(() => {
    const todayStr = new Date().toDateString();
    const today: typeof conversations = [];
    const earlier: typeof conversations = [];
    for (const c of conversations) {
      if (new Date(c.updatedAt).toDateString() === todayStr) {
        today.push(c);
      } else {
        earlier.push(c);
      }
    }
    return { todayConvs: today, earlierConvs: earlier };
  }, [conversations]);

  const activeVaultEntry = savedVaults.find(
    (v) => v.path === settings.vaultPath
  );
  const vaultDisplayName = activeVaultEntry?.name
    ? activeVaultEntry.name
    : settings.vaultPath
      ? settings.vaultPath.split(/[\\/]/).filter(Boolean).pop() ||
        settings.vaultPath
      : "选择本地笔记库…";

  const renderGroup = (label: string, list: typeof conversations) => {
    if (list.length === 0) return null;
    return (
      <div className="flex flex-col gap-[3px]">
        <div className="flex h-[26px] items-center justify-between px-[8px]">
          <span
            className="text-[11px] font-semibold tracking-[0.4px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            {label}
          </span>
          <span
            className="rounded-[6px] px-[5px] py-[1px] font-mono text-[11px]"
            style={{
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-tertiary)",
            }}
          >
            {list.length}
          </span>
        </div>

        {list.map((conv) => {
          const isActive = conv.id === activeConversationId;
          return (
            <div
              key={conv.id}
              onClick={() => selectConversation(conv.id)}
              className="group flex h-[38px] items-center justify-between gap-[7px] rounded-[10px] border px-[9px] text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: isActive
                  ? floating
                    ? "var(--accent-soft)"
                    : "var(--bg-surface)"
                  : "transparent",
                borderColor: isActive
                  ? floating
                    ? "var(--accent-line)"
                    : "transparent"
                  : "transparent",
                boxShadow: isActive ? "var(--shadow-card)" : undefined,
                color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              <div className="flex items-center gap-[7px] min-w-0">
                {isActive && (
                  <span
                    className="h-[12px] w-[2px] shrink-0 rounded-[1px]"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <MessageSquare
                  className="h-[11px] w-[11px] shrink-0"
                  style={{
                    color: isActive
                      ? "var(--accent-text)"
                      : "var(--text-tertiary)",
                  }}
                />
                <span
                  className={`truncate ${isActive ? "font-medium" : "font-normal"}`}
                >
                  {conv.title}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteConversation(conv.id);
                }}
                aria-label={`删除对话 ${conv.title}`}
                className={`rounded-[4px] p-0.5 transition-all cursor-pointer shrink-0 text-[var(--text-tertiary)] hover:text-[var(--del)] hover:bg-[var(--del-bg)] ${
                  isActive
                    ? "opacity-75 hover:opacity-100"
                    : "opacity-0 group-hover:opacity-100"
                }`}
              >
                <Trash2 className="h-[11px] w-[11px]" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <aside
      className={`flex shrink-0 flex-col h-full overflow-hidden gap-[12px] select-none ${
        floating
          ? "rounded-[18px] border px-[14px] py-[16px]"
          : "px-[12px] py-[14px]"
      }`}
      style={{
        width: `${floating ? 264 : width}px`,
        backgroundColor: floating ? "var(--bg-panel)" : "var(--rail)",
        borderColor: floating ? "var(--border-default)" : undefined,
        boxShadow: floating ? "var(--shadow-float-rail)" : undefined,
      }}
    >
      {/* New Chat Button (36px, r=10, exact Crysto 2.0 spec) */}
      <button
        type="button"
        onClick={() => createConversation()}
        className="flex h-[36px] w-full shrink-0 items-center justify-center gap-[7px] rounded-[10px] border text-[12px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
        style={{
          backgroundColor: floating ? "var(--bg-surface)" : "transparent",
          borderColor: floating
            ? "var(--border-default)"
            : "var(--border-strong)",
          color: "var(--text-primary)",
        }}
      >
        <Plus
          className="h-[11px] w-[11px]"
          style={{ color: "var(--accent-text)" }}
        />
        <span>新建对话</span>
      </button>

      {/* Scrollable conversation groups */}
      <ScrollArea
        className="flex-1"
        viewportClassName="flex flex-col gap-[10px]"
      >
        {renderGroup("今天", todayConvs)}
        {renderGroup("更早", earlierConvs)}
      </ScrollArea>

      {/* Rail Footer: Note count + Git status (exact Crysto 2.0 spec) */}
      <div
        className="flex flex-col gap-[6px] border-t px-[8px] pt-[10px] pb-[4px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="flex h-[16px] items-center gap-[7px] pl-[3px] text-[10px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          <Layers className="h-[9px] w-[9px] shrink-0" />
          <span>{noteCount} 篇笔记</span>
        </div>

        <button
          type="button"
          onClick={() => setActiveRightMode("history")}
          className="flex h-[16px] items-center gap-[7px] pl-[3px] text-left text-[10px] cursor-pointer hover:opacity-85"
          style={{ color: "var(--text-tertiary)" }}
          title="查看 Git 版本历史与回档"
        >
          <History
            className="h-[9px] w-[9px] shrink-0"
            style={{
              color: gitStatus?.isRepo
                ? "var(--mark-add)"
                : "var(--text-tertiary)",
            }}
          />
          <span className="truncate">
            {gitStatus?.isRepo
              ? `${gitStatus.branch || "main"} · ${gitCommits.length} 个快照`
              : "未初始化 Git 快照"}
          </span>
        </button>
      </div>

      {/* Bottom: Vault Selector (38px, r=11, drop-up menu) */}
      <VaultMenu
        open={vaultMenuOpen}
        onOpenChange={setVaultMenuOpen}
        trigger={
          <button
            type="button"
            onClick={() => setVaultMenuOpen((v) => !v)}
            title={settings.vaultPath || "点击切换或添加本地 Markdown 笔记库"}
            className="flex h-[38px] w-full shrink-0 items-center justify-between gap-[7px] rounded-[11px] border px-[10px] text-left cursor-pointer transition-colors hover:opacity-95"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: vaultMenuOpen
                ? "var(--accent-line)"
                : "var(--border-default)",
            }}
          >
            <div className="flex items-center gap-[7px] min-w-0">
              <Folder
                className="h-[11px] w-[11px] shrink-0"
                style={{
                  color: settings.vaultPath
                    ? "var(--text-tertiary)"
                    : "var(--warn-muted)",
                }}
              />
              <span
                className="truncate font-mono text-[11px] tracking-[-0.1px]"
                style={{
                  color: settings.vaultPath
                    ? "var(--text-secondary)"
                    : "var(--warn-muted)",
                }}
              >
                {vaultDisplayName}
              </span>
            </div>
            <ChevronDown
              className={`h-[10px] w-[10px] shrink-0 transition-transform ${
                vaultMenuOpen ? "rotate-180" : ""
              }`}
              style={{ color: "var(--text-tertiary)" }}
            />
          </button>
        }
      />
    </aside>
  );
}
