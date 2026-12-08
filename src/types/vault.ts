export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  children?: FileNode[] | null;
}

export interface VaultIndexEntry {
  path: string;
  title: string;
  tags: string[];
  excerpt: string;
  sizeBytes: number;
}

export interface SearchHit {
  path: string;
  lineNumber: number;
  snippet: string;
}

export type ChangeAction = "create" | "update" | "delete";
export type ChangeStatus = "pending" | "accepted" | "rejected";

export interface PendingChange {
  id: string;
  conversationId: string;
  path: string;
  action: ChangeAction;
  originalContent: string;
  proposedContent: string;
  reason: string;
  status: ChangeStatus;
  createdAt: string;
}

export interface ScrapedPage {
  url: string;
  title: string;
  excerpt: string;
  markdown: string;
  fetchedAt: string;
}

export interface GitStatusInfo {
  gitAvailable: boolean;
  isRepo: boolean;
  branch: string;
  dirtyCount: number;
  hasCommits: boolean;
}

export interface GitCommitFile {
  status: string;
  path: string;
}

export interface GitCommitInfo {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
  files: GitCommitFile[];
}
