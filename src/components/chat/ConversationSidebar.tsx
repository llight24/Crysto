import { useMemo } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import type { FileNode } from "../../types/vault";
import { ScrollArea } from "../ui/ScrollArea";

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

export function ConversationSidebar() {
  const {
    conversations,
    activeConversationId,
    createConversation,
    selectConversation,
    deleteConversation,
  } = useChatStore();
  const { fileTree, pendingChanges, gitCommits } = useVaultStore();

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

  const renderGroup = (label: string, list: typeof conversations) => {
    if (list.length === 0) return null;
    return (
      <div className="flex flex-col gap-[10px]">
        <div className="flex items-center justify-between px-[10px]">
          <span
            className="text-[11px] leading-[16px]"
            style={{ color: "var(--text-secondary)" }}
          >
            {label}
          </span>
          <span
            className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
            style={{ color: "var(--text-tertiary)" }}
          >
            {list.length}
          </span>
        </div>

        <div className="flex flex-col" style={{ gap: "var(--tree-item-gap)" }}>
          {list.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                onClick={() => selectConversation(conv.id)}
                className="group relative flex items-center justify-between gap-[10px] border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  padding: isActive
                    ? "var(--row-py) 14px"
                    : "var(--row-py) 10px",
                  borderRadius: isActive ? "14px" : "10px",
                  backgroundColor: isActive ? "var(--bg-panel)" : "transparent",
                  borderColor: isActive
                    ? "var(--border-default)"
                    : "transparent",
                  boxShadow: isActive ? "var(--island-shadow)" : undefined,
                  color: isActive
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                }}
              >
                <span className="truncate text-[13px] leading-[18px] font-medium">
                  {conv.title}
                </span>
                <div className="flex items-center gap-[4px] shrink-0">
                  {isActive && pendingChanges.length > 0 && (
                    <span
                      className="rounded-[8px] px-[6px] font-mono text-[11px] leading-[16px] font-medium tabular-nums"
                      style={{
                        backgroundColor: "var(--mod-bg)",
                        color: "var(--accent-text)",
                      }}
                    >
                      {pendingChanges.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(conv.id);
                    }}
                    aria-label={`删除对话 ${conv.title}`}
                    className={`rounded-[6px] p-1 transition-colors cursor-pointer text-[var(--text-tertiary)] hover:text-[var(--del-text)] hover:bg-[var(--del-bg)] ${
                      isActive
                        ? "opacity-60 hover:opacity-100"
                        : "opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    <Trash2 className="h-[12px] w-[12px]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <aside
      className="crysto-island flex h-full w-full flex-col justify-between overflow-hidden select-none min-w-0"
      style={{ padding: "var(--panel-pad)", gap: "var(--panel-gap)" }}
    >
      <div
        className="flex flex-1 min-h-0 flex-col"
        style={{ gap: "var(--panel-gap)" }}
      >
        {/* Primary New Chat CTA (exact Stitch 01_workspace) */}
        <button
          type="button"
          onClick={() => createConversation()}
          className="inline-flex w-full shrink-0 items-center justify-center gap-[10px] rounded-[16px] px-[16px] py-[10px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
          style={{
            backgroundColor: "var(--accent)",
            boxShadow: "var(--shadow-island)",
          }}
        >
          <Plus className="h-[16px] w-[16px]" aria-hidden="true" />
          <span>新建对话</span>
        </button>

        {/* Scrollable conversation groups */}
        <ScrollArea
          className="flex-1 min-h-0"
          viewportClassName="flex flex-col gap-[24px]"
        >
          {renderGroup("今天", todayConvs)}
          {renderGroup("更早", earlierConvs)}
          {conversations.length === 0 && (
            <div
              className="px-[10px] py-[16px] text-[12px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              暂无对话，点击上方按钮新建
            </div>
          )}
        </ScrollArea>
      </div>

      {/* Vault Local Status Footer (exact Stitch 01_workspace) */}
      <div
        className="flex shrink-0 flex-col gap-[6px] border-t pt-[16px] px-[6px]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center justify-between gap-[8px]">
          <span
            className="text-[11px] leading-[16px]"
            style={{ color: "var(--text-secondary)" }}
          >
            本地优先 · 磁盘存储
          </span>
          <span
            className="font-mono text-[11px] leading-[16px] font-medium tabular-nums"
            style={{ color: "var(--text-tertiary)" }}
          >
            {noteCount.toLocaleString()} 篇
          </span>
        </div>
        <span
          className="text-[11px] leading-[16px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          {gitCommits[0]
            ? `已自动存档 · ${gitCommits[0].shortHash}`
            : "本地 Git 快照就绪"}
        </span>
      </div>
    </aside>
  );
}
