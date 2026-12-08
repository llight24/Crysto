export interface ModelCapabilities {
  text: boolean;
  vision: boolean;
  tools: boolean;
}

export interface ModelConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  capabilities: ModelCapabilities;
  createdAt: string;
}

export type ThemePreference = "system" | "light" | "dark";
export type WritePermissionMode = "ask" | "auto" | "full";

export interface AppSettings {
  vaultPath: string;
  activeModelId: string | null;
  theme: ThemePreference;
  autoGitCommit: boolean;
}

export interface GitAdvancedSettings {
  snapshotBeforeSend: boolean;
  commitTemplate: string;
  retentionDays: string;
  rollbackBranchPrefix: string;
  remoteUrl: string;
  autoPush: boolean;
}

export type ApiCompatibility = "openai" | "anthropic" | "ollama" | "gemini";
export type ReasoningEffort = "none" | "low" | "medium" | "high";

export interface CustomHeaderEntry {
  id: string;
  key: string;
  value: string;
}

export interface ModelAdvancedParams {
  enabled: boolean;
  compatibility: ApiCompatibility;
  extraModelIds: string[];
  headers: CustomHeaderEntry[];
  temperature: number;
  topP: number;
  maxContextTokens: number;
  maxTokens: number;
  streaming: boolean;
  autoRetry: boolean;
  requestLog: boolean;
  timeoutSeconds: number;
  customSystemPrompt?: string;
}
