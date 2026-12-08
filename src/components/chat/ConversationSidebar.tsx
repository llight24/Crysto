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

export function ConversationSidebar({ width = 180 }: { width?: number }) {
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
      <div className="flex flex-col gap-[2px]">
        <div className="flex h-[26px] items-center justify-between px-2">
          <span
            className="text-[10px] font-semibold tracking-[0.4px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            {label}
          </span>
          <span
            className="rounded-[6px] px-[5px] py-[1px] text-[9.5px] font-medium"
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
              className="group flex h-8 items-center justify-between gap-1.5 rounded-[6px] border px-[7px] text-[12px] cursor-pointer transition-colors"
              style={{
                backgroundColor: isActive ? "var(--bg-surface)" : "transparent",
                borderColor: isActive ? "var(--border-subtle)" : "transparent",
                color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
              }}
            >
              <div className="flex items-center gap-[7px] min-w-0">
                <MessageSquare
                  className="h-3 w-3 shrink-0"
                  style={{
                    color: isActive
                      ? "var(--accent-text)"
                      : "var(--text-tertiary)",
                  }}
                />
                <span className="truncate">{conv.title}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteConversation(conv.id);
                }}
                aria-label={`删除对话 ${conv.title}`}
                className="opacity-0 group-hover:opacity-100 rounded-[4px] p-0.5 transition-all cursor-pointer shrink-0 text-[var(--text-tertiary)] hover:text-[var(--del)] hover:bg-[var(--del-bg)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <aside
      className="flex shrink-0 flex-col h-full overflow-hidden px-2 py-3 gap-2 select-none"
      style={{
        width: `${width}px`,
        backgroundColor: "var(--bg-app)",
      }}
    >
      {/* New Chat Button (32px, bg-surface, border-default, r=6) */}
      <button
        type="button"
        onClick={() => createConversation()}
        className="flex h-8 w-full shrink-0 items-center justify-center gap-[7px] rounded-[6px] border text-[12px] font-medium cursor-pointer transition-colors hover:opacity-90"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-default)",
          color: "var(--text-primary)",
        }}
      >
        <Plus className="h-[11px] w-[11px]" style={{ color: "var(--accent-text)" }} />
        <span>新建对话</span>
      </button>

      {/* Scrollable conversation groups */}
      <ScrollArea className="flex-1" viewportClassName="py-1 flex flex-col gap-2.5">
        {renderGroup("今天", todayConvs)}
        {renderGroup("更早", earlierConvs)}
      </ScrollArea>

      {/* Rail Footer: Note count, Git status, Vault Selector */}
      <div
        className="flex flex-col gap-1.5 border-t pt-2.5 pb-1"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="flex h-4 items-center gap-[7px] pl-[3px] text-[10px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          <Layers className="h-[10px] w-[10px] shrink-0" />
          <span>{noteCount} 篇笔记</span>
        </div>

        <button
          type="button"
          onClick={() => setActiveRightMode("history")}
          className="flex h-4 items-center gap-[7px] pl-[3px] text-left text-[10px] cursor-pointer hover:opacity-85"
          style={{ color: "var(--text-tertiary)" }}
          title="查看 Git 版本历史与回档"
        >
          <History
            className="h-[10px] w-[10px] shrink-0"
            style={{
              color: gitStatus?.isRepo ? "var(--add)" : "var(--text-tertiary)",
            }}
          />
          <span className="truncate">
            {gitStatus?.isRepo
              ? `${gitStatus.branch || "main"} · ${gitCommits.length} 个快照`
              : "未初始化 Git 快照"}
          </span>
        </button>

        <VaultMenu
          open={vaultMenuOpen}
          onOpenChange={setVaultMenuOpen}
          trigger={
            <button
              type="button"
              onClick={() => setVaultMenuOpen((v) => !v)}
              title={settings.vaultPath || "点击切换或添加本地 Markdown 笔记库"}
              className="mt-0.5 flex h-7 w-full items-center justify-between gap-1 rounded-[6px] border px-[6px] text-left cursor-pointer transition-colors hover:opacity-90"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: vaultMenuOpen
                  ? "var(--accent-line)"
                  : "var(--border-subtle)",
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Folder
                  className="h-[11px] w-[11px] shrink-0"
                  style={{
                    color: settings.vaultPath
                      ? "var(--text-tertiary)"
                      : "var(--warn)",
                  }}
                />
                <span
                  className="truncate text-[10.5px]"
                  style={{
                    color: settings.vaultPath
                      ? "var(--text-secondary)"
                      : "var(--warn)",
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
      </div>
    </aside>
  );
}
