import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { AppSettings, ModelConfig } from "../types/model";
import type { ChatMessageRecord, Conversation } from "../types/chat";
import type {
  ChangeAction,
  FileNode,
  GitCommitInfo,
  GitStatusInfo,
  PendingChange,
  ScrapedPage,
  SearchHit,
  VaultIndexEntry,
} from "../types/vault";

export const tauriApi = {
  // Dialogs
  pickVaultDirectory: async (): Promise<string | null> => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "选择本地 Markdown 笔记库文件夹",
    });
    return typeof selected === "string" ? selected : null;
  },

  // Settings & Models
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<void>("save_settings", { settings }),
  listModels: () => invoke<ModelConfig[]>("list_models"),
  upsertModel: (model: ModelConfig) => invoke<void>("upsert_model", { model }),
  deleteModel: (id: string) => invoke<void>("delete_model", { id }),

  // Conversations & Messages
  listConversations: () => invoke<Conversation[]>("list_conversations"),
  upsertConversation: (conv: Conversation) =>
    invoke<void>("upsert_conversation", { conv }),
  deleteConversation: (id: string) =>
    invoke<void>("delete_conversation", { id }),
  listMessages: (conversationId: string) =>
    invoke<ChatMessageRecord[]>("list_messages", { conversationId }),
  saveMessage: (msg: ChatMessageRecord) => invoke<void>("save_message", { msg }),

  // Pending Changes
  listPendingChanges: () => invoke<PendingChange[]>("list_pending_changes"),
  upsertPendingChange: (change: PendingChange) =>
    invoke<void>("upsert_pending_change", { change }),
  updatePendingChangeStatus: (id: string, status: string) =>
    invoke<void>("update_pending_change_status", { id, status }),

  // Vault FS
  scanVault: (vaultPath: string) => invoke<FileNode[]>("scan_vault", { vaultPath }),
  getVaultIndex: (vaultPath: string) =>
    invoke<VaultIndexEntry[]>("get_vault_index", { vaultPath }),
  readNote: (vaultPath: string, relPath: string) =>
    invoke<string>("read_note", { vaultPath, relPath }),
  searchNotes: (vaultPath: string, query: string) =>
    invoke<SearchHit[]>("search_notes", { vaultPath, query }),
  applyNoteChange: (params: {
    vaultPath: string;
    relPath: string;
    action: ChangeAction;
    content: string;
    commitMessage?: string;
    autoCommit?: boolean;
  }) => invoke<string>("apply_note_change", params),
  moveNote: (params: {
    vaultPath: string;
    fromRelPath: string;
    toRelPath: string;
    autoCommit?: boolean;
  }) => invoke<string>("move_note", params),

  // Web Scraper
  fetchUrlAsMarkdown: (url: string) =>
    invoke<ScrapedPage>("fetch_url_as_markdown", { url }),

  // HTTP Proxy for LLM APIs (bypasses WebView CORS)
  httpRequest: (request: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutSeconds?: number;
  }) =>
    invoke<{ status: number; body: string }>("http_request", { request }),

  // Git
  gitStatus: (vaultPath: string) =>
    invoke<GitStatusInfo>("git_status", { vaultPath }),
  gitInit: (vaultPath: string) => invoke<GitStatusInfo>("git_init", { vaultPath }),
  gitCommitSnapshot: (
    vaultPath: string,
    message: string,
    paths?: string[]
  ) => invoke<string | null>("git_commit_snapshot", { vaultPath, message, paths }),
  gitLog: (vaultPath: string, relPath?: string, limit = 60) =>
    invoke<GitCommitInfo[]>("git_log", { vaultPath, relPath, limit }),
  gitGetFileAtCommit: (
    vaultPath: string,
    commitRef: string,
    relPath: string
  ) =>
    invoke<string | null>("git_get_file_at_commit", {
      vaultPath,
      commitRef,
      relPath,
    }),
  gitRestoreFile: (
    vaultPath: string,
    commitHash: string,
    relPath: string
  ) =>
    invoke<string>("git_restore_file", { vaultPath, commitHash, relPath }),
  gitRestoreVault: (vaultPath: string, commitHash: string) =>
    invoke<string>("git_restore_vault", { vaultPath, commitHash }),

  // System Fonts
  listSystemFonts: () => invoke<string[]>("list_system_fonts"),
};
