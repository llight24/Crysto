import { MessageList } from "./MessageList";
import { Composer } from "./Composer";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";

export function ChatPane() {
  const pendingChanges = useVaultStore((s) => s.pendingChanges);
  const activeConversation = useChatStore((s) =>
    s.conversations.find((c) => c.id === s.activeConversationId)
  );
  const { getActiveModel } = useSettingsStore();
  const activeModel = getActiveModel();

  return (
    <section className="crysto-island flex h-full w-full flex-col justify-between overflow-hidden min-w-0">
      {/* Session Header (exact Stitch 01_workspace Pane 2) */}
      <div
        className="flex shrink-0 items-center justify-between gap-[12px] border-b"
        style={{
          borderColor: "var(--border-subtle)",
          padding: "var(--reader-header-py) var(--reader-header-px)",
        }}
      >
        <div className="flex items-center gap-[10px] min-w-0">
          <h1
            className="m-0 truncate text-[16px] leading-[24px] font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {activeConversation?.title || "新对话"}
          </h1>
          {pendingChanges.length > 0 && (
            <span
              className="shrink-0 rounded-full px-[10px] py-[4px] text-[11px] leading-[16px] tabular-nums"
              style={{
                backgroundColor: "var(--warn-bg)",
                color: "var(--warn-text)",
              }}
            >
              {pendingChanges.length} 项变更
            </span>
          )}
        </div>

        {activeModel && (
          <span
            className="shrink-0 truncate max-w-[140px] rounded-full border px-[10px] py-[4px] font-mono text-[11px] leading-[16px] font-medium"
            style={{
              backgroundColor: "var(--bg-panel)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            {activeModel.modelId || activeModel.name}
          </span>
        )}
      </div>

      {/* Conversation Scroll Stream */}
      <MessageList />

      {/* Floating Bottom Prompt Composer */}
      <Composer />
    </section>
  );
}
