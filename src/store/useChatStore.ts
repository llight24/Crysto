import { create } from "zustand";
import type {
  ChatMessage,
  ChatMessageRecord,
  ComposerAttachment,
  Conversation,
  MessageChangeRef,
} from "../types/chat";
import { tauriApi } from "../services/tauriApi";
import { runNoteOrganizationAgent } from "../services/noteAgent";
import { useSettingsStore } from "./useSettingsStore";
import { useVaultStore } from "./useVaultStore";

function parseRecord(rec: ChatMessageRecord): ChatMessage {
  let attachments: ComposerAttachment[] = [];
  let changes: MessageChangeRef[] = [];
  try {
    attachments = JSON.parse(rec.attachmentsJson || "[]");
  } catch {
    attachments = [];
  }
  try {
    changes = JSON.parse(rec.changesJson || "[]");
  } catch {
    changes = [];
  }
  return {
    id: rec.id,
    conversationId: rec.conversationId,
    role: rec.role === "assistant" ? "assistant" : "user",
    content: rec.content,
    attachments,
    changes,
    createdAt: rec.createdAt,
  };
}

function toRecord(msg: ChatMessage): ChatMessageRecord {
  return {
    id: msg.id,
    conversationId: msg.conversationId,
    role: msg.role,
    content: msg.content,
    attachmentsJson: JSON.stringify(msg.attachments),
    changesJson: JSON.stringify(msg.changes),
    createdAt: msg.createdAt,
  };
}

export interface PendingQuoteItem {
  id: string;
  sourcePath?: string;
  content: string;
}

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  pendingQuotes: PendingQuoteItem[];
  isSending: boolean;
  progressText: string;
  errorText: string | null;
  abortController: AbortController | null;

  loadConversations: () => Promise<void>;
  createConversation: (title?: string) => Promise<Conversation>;
  selectConversation: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  enqueueQuote: (content: string, sourcePath?: string) => void;
  consumePendingQuotes: () => PendingQuoteItem[];
  sendMessage: (
    text: string,
    attachments: ComposerAttachment[]
  ) => Promise<void>;
  cancelSend: () => void;
  clearError: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversationId: null,
  messages: [],
  pendingQuotes: [],
  isSending: false,
  progressText: "",
  errorText: null,
  abortController: null,

  enqueueQuote: (content: string, sourcePath?: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    set((state) => ({
      pendingQuotes: [
        ...state.pendingQuotes,
        { id: crypto.randomUUID(), sourcePath, content: trimmed },
      ],
    }));
  },

  consumePendingQuotes: () => {
    const items = get().pendingQuotes;
    if (items.length > 0) {
      set({ pendingQuotes: [] });
    }
    return items;
  },

  loadConversations: async () => {
    const convs = await tauriApi.listConversations();
    if (convs.length > 0) {
      const activeId = convs[0].id;
      const records = await tauriApi.listMessages(activeId);
      set({
        conversations: convs,
        activeConversationId: activeId,
        messages: records.map(parseRecord),
      });
    } else {
      const created = await get().createConversation("新笔记整理对话");
      set({
        conversations: [created],
        activeConversationId: created.id,
        messages: [],
      });
    }
  },

  createConversation: async (title = "新笔记整理对话") => {
    const now = new Date().toISOString();
    const conv: Conversation = {
      id: crypto.randomUUID(),
      title,
      createdAt: now,
      updatedAt: now,
    };
    await tauriApi.upsertConversation(conv);
    set((state) => ({
      conversations: [conv, ...state.conversations],
      activeConversationId: conv.id,
      messages: [],
      errorText: null,
    }));
    return conv;
  },

  selectConversation: async (id: string) => {
    const records = await tauriApi.listMessages(id);
    set({
      activeConversationId: id,
      messages: records.map(parseRecord),
      errorText: null,
    });
  },

  deleteConversation: async (id: string) => {
    await tauriApi.deleteConversation(id);
    const remaining = get().conversations.filter((c) => c.id !== id);
    if (remaining.length === 0) {
      const fresh = await get().createConversation("新笔记整理对话");
      set({
        conversations: [fresh],
        activeConversationId: fresh.id,
        messages: [],
      });
    } else if (get().activeConversationId === id) {
      const nextId = remaining[0].id;
      const records = await tauriApi.listMessages(nextId);
      set({
        conversations: remaining,
        activeConversationId: nextId,
        messages: records.map(parseRecord),
      });
    } else {
      set({ conversations: remaining });
    }
  },

  sendMessage: async (text: string, attachments: ComposerAttachment[]) => {
    const { settings, getActiveModel } = useSettingsStore.getState();
    const model = getActiveModel();

    if (!settings.vaultPath) {
      set({ errorText: "请先在右上角「设置」中选择本地 Markdown 笔记库文件夹。" });
      useSettingsStore.getState().setSettingsDialogOpen(true);
      return;
    }

    if (!model) {
      set({ errorText: "请先在「设置」中至少添加一个 OpenAI 兼容模型配置。" });
      useSettingsStore.getState().setSettingsDialogOpen(true);
      return;
    }

    const hasImage = attachments.some((a) => a.kind === "image");
    if (hasImage && !model.capabilities.vision) {
      set({
        errorText: `当前模型「${model.name}」未启用多模态/视觉能力，请移除图片附件或切换至支持多模态的模型。`,
      });
      return;
    }

    let convId = get().activeConversationId;
    if (!convId) {
      const conv = await get().createConversation();
      convId = conv.id;
    }

    // Auto-title conversation on first user message
    const existingMessages = get().messages;
    if (existingMessages.length === 0) {
      const autoTitleSource =
        text.trim() ||
        (attachments[0]?.kind === "url"
          ? attachments[0].page.title
          : attachments[0]?.kind === "file"
            ? attachments[0].name
            : "图片整理");
      const autoTitle = autoTitleSource.slice(0, 26);
      const currentConv = get().conversations.find((c) => c.id === convId);
      if (currentConv) {
        const updatedConv: Conversation = {
          ...currentConv,
          title: autoTitle,
          updatedAt: new Date().toISOString(),
        };
        await tauriApi.upsertConversation(updatedConv);
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === convId ? updatedConv : c
          ),
        }));
      }
    }

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      conversationId: convId,
      role: "user",
      content: text.trim(),
      attachments,
      changes: [],
      createdAt: new Date().toISOString(),
    };

    await tauriApi.saveMessage(toRecord(userMsg));

    const controller = new AbortController();
    set((state) => ({
      messages: [...state.messages, userMsg],
      isSending: true,
      progressText: "正在准备素材…",
      errorText: null,
      abortController: controller,
    }));

    try {
      // Honor "发送消息前先存档" Git advanced setting
      const { gitAdvanced } = useSettingsStore.getState();
      if (gitAdvanced.snapshotBeforeSend) {
        await tauriApi
          .gitCommitSnapshot(
            settings.vaultPath,
            `chore: auto-snapshot before AI organize`
          )
          .catch(() => {});
      }

      const historyForLlm = existingMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const { assistantReply, proposals } = await runNoteOrganizationAgent({
        vaultPath: settings.vaultPath,
        conversationId: convId,
        model,
        userText: text,
        attachments,
        historyMessages: historyForLlm,
        onProgress: (statusText) => set({ progressText: statusText }),
        onProposalCreated: (proposal) => {
          const vaultStore = useVaultStore.getState();
          vaultStore.addPendingChange(proposal);
          const perm = useSettingsStore.getState().writePermission;
          if (perm === "full" || (perm === "auto" && proposal.action === "create")) {
            vaultStore.acceptChange(proposal.id).catch(console.error);
          }
        },
        signal: controller.signal,
      });

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        conversationId: convId,
        role: "assistant",
        content: assistantReply,
        attachments: [],
        changes: proposals.map((p) => ({
          changeId: p.id,
          path: p.path,
          action: p.action,
          reason: p.reason,
        })),
        createdAt: new Date().toISOString(),
      };

      await tauriApi.saveMessage(toRecord(assistantMsg));
      set((state) => ({
        messages: [...state.messages, assistantMsg],
        isSending: false,
        progressText: "",
        abortController: null,
      }));
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "AbortError"
          ? "已取消本次整理任务。"
          : err instanceof Error
            ? err.message
            : String(err);
      set({
        isSending: false,
        progressText: "",
        errorText: msg,
        abortController: null,
      });
    }
  },

  cancelSend: () => {
    get().abortController?.abort();
  },

  clearError: () => set({ errorText: null }),
}));
