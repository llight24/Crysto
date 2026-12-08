import type { ChangeAction, ScrapedPage } from "./vault";

export type ComposerAttachment =
  | {
      id: string;
      kind: "url";
      page: ScrapedPage;
    }
  | {
      id: string;
      kind: "image";
      name: string;
      mimeType: string;
      dataUrl: string;
    }
  | {
      id: string;
      kind: "file";
      name: string;
      content: string;
    }
  | {
      id: string;
      kind: "quote";
      sourcePath?: string;
      label: string;
      content: string;
    };

export interface MessageChangeRef {
  changeId: string;
  path: string;
  action: ChangeAction;
  reason: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  attachments: ComposerAttachment[];
  changes: MessageChangeRef[];
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  attachmentsJson: string;
  changesJson: string;
  createdAt: string;
}
