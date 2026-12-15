import { create } from "zustand";
import type {
  FileNode,
  GitCommitInfo,
  GitStatusInfo,
  PendingChange,
} from "../types/vault";
import { tauriApi } from "../services/tauriApi";
import { useSettingsStore } from "./useSettingsStore";

export type RightPaneMode = "review" | "vault" | "history";

export const RIGHT_SIDEBAR_MIN = 280;
export const RIGHT_SIDEBAR_MAX = 420;
export const RIGHT_SIDEBAR_DEFAULT = 338;
export const MIN_RIGHT_MAIN_PX = 360;
const RIGHT_SIDEBAR_STORAGE_KEY = "crysto:width-right-sidebar";

export function clampRightSidebarWidth(
  desired: number,
  totalWidth: number
): number {
  const dynamicMax =
    totalWidth > 0
      ? Math.max(
          RIGHT_SIDEBAR_MIN,
          Math.min(RIGHT_SIDEBAR_MAX, totalWidth - MIN_RIGHT_MAIN_PX)
        )
      : RIGHT_SIDEBAR_MAX;
  return Math.min(dynamicMax, Math.max(RIGHT_SIDEBAR_MIN, desired));
}

interface VaultState {
  fileTree: FileNode[];
  pendingChanges: PendingChange[];
  activeChangeId: string | null;
  activeRightMode: RightPaneMode;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  rightSidebarWidth: number;
  rightPanelCollapsed: boolean;
  favoriteNotes: string[];

  // Vault explorer open file
  selectedNotePath: string | null;
  selectedNoteContent: string;
  selectedNoteDirty: boolean;

  // Git state
  gitStatus: GitStatusInfo | null;
  gitCommits: GitCommitInfo[];
  gitFilterPath: string | null;
  gitLoading: boolean;

  refreshVault: (vaultPath?: string) => Promise<void>;
  loadPendingChanges: () => Promise<void>;
  addPendingChange: (change: PendingChange) => void;
  updateProposedContent: (changeId: string, content: string) => Promise<void>;
  acceptChange: (changeId: string) => Promise<void>;
  rejectChange: (changeId: string) => Promise<void>;
  acceptAllChanges: () => Promise<void>;
  rejectAllChanges: () => Promise<void>;

  setActiveChangeId: (id: string | null) => void;
  setActiveRightMode: (mode: RightPaneMode) => void;
  setLeftSidebarOpen: (open: boolean) => void;
  setRightSidebarOpen: (open: boolean) => void;
  toggleRightSidebar: () => void;
  setRightSidebarWidth: (width: number | ((prev: number) => number)) => void;
  persistRightSidebarWidth: () => void;
  setRightPanelCollapsed: (collapsed: boolean) => void;
  toggleFavoriteNote: (relPath: string) => void;
  createNewNote: (relPath: string) => Promise<void>;
  moveNote: (fromRelPath: string, targetDirRelPath: string) => Promise<string | null>;

  openNote: (relPath: string) => Promise<void>;
  setSelectedNoteContent: (content: string) => void;
  saveSelectedNote: () => Promise<void>;

  refreshGit: (filterPath?: string | null) => Promise<void>;
  initGitRepo: () => Promise<void>;
  createManualSnapshot: (message: string) => Promise<string | null>;
  restoreFileFromCommit: (commitHash: string, relPath: string) => Promise<void>;
  restoreVaultFromCommit: (commitHash: string) => Promise<void>;
}

export const useVaultStore = create<VaultState>((set, get) => ({
  fileTree: [],
  pendingChanges: [],
  activeChangeId: null,
  activeRightMode: "review",
  leftSidebarOpen: true,
  rightSidebarOpen: true,
  rightSidebarWidth: (() => {
    try {
      const saved = Number(localStorage.getItem(RIGHT_SIDEBAR_STORAGE_KEY));
      if (saved >= RIGHT_SIDEBAR_MIN && saved <= RIGHT_SIDEBAR_MAX) return saved;
    } catch {
      // ignore
    }
    return RIGHT_SIDEBAR_DEFAULT;
  })(),
  rightPanelCollapsed: false,
  favoriteNotes: (() => {
    try {
      const raw = localStorage.getItem("crysto:favorites");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  })(),

  selectedNotePath: null,
  selectedNoteContent: "",
  selectedNoteDirty: false,

  gitStatus: null,
  gitCommits: [],
  gitFilterPath: null,
  gitLoading: false,

  refreshVault: async (overridePath?: string) => {
    const vaultPath = overridePath ?? useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) {
      set({ fileTree: [], gitStatus: null, gitCommits: [] });
      return;
    }
    try {
      const tree = await tauriApi.scanVault(vaultPath);
      set({ fileTree: tree });
    } catch (err) {
      console.error("Failed to scan vault:", err);
    }
    await get().refreshGit(get().gitFilterPath);
  },

  loadPendingChanges: async () => {
    const changes = await tauriApi.listPendingChanges();
    set({
      pendingChanges: changes,
      activeChangeId: changes[0]?.id ?? null,
      activeRightMode: changes.length > 0 ? "review" : get().activeRightMode,
    });
  },

  addPendingChange: (change: PendingChange) => {
    set((state) => {
      const existingIdx = state.pendingChanges.findIndex((c) => c.id === change.id);
      const next =
        existingIdx >= 0
          ? state.pendingChanges.map((c, i) => (i === existingIdx ? change : c))
          : [...state.pendingChanges, change];
      return {
        pendingChanges: next,
        activeChangeId: change.id,
        activeRightMode: "review",
      };
    });
  },

  updateProposedContent: async (changeId: string, content: string) => {
    const target = get().pendingChanges.find((c) => c.id === changeId);
    if (!target) return;
    const updated: PendingChange = { ...target, proposedContent: content };
    set((state) => ({
      pendingChanges: state.pendingChanges.map((c) =>
        c.id === changeId ? updated : c
      ),
    }));
    await tauriApi.upsertPendingChange(updated);
  },

  acceptChange: async (changeId: string) => {
    const { vaultPath, autoGitCommit } = useSettingsStore.getState().settings;
    const target = get().pendingChanges.find((c) => c.id === changeId);
    if (!target || !vaultPath) return;

    const commitMsg = `ai: ${target.action} ${target.path}${
      target.reason ? ` - ${target.reason.slice(0, 60)}` : ""
    }`;

    await tauriApi.applyNoteChange({
      vaultPath,
      relPath: target.path,
      action: target.action,
      content: target.proposedContent,
      commitMessage: commitMsg,
      autoCommit: autoGitCommit,
    });

    await tauriApi.updatePendingChangeStatus(changeId, "accepted");

    set((state) => {
      const remaining = state.pendingChanges.filter((c) => c.id !== changeId);
      const nextActive =
        state.activeChangeId === changeId
          ? remaining[0]?.id ?? null
          : state.activeChangeId;
      return {
        pendingChanges: remaining,
        activeChangeId: nextActive,
      };
    });

    // If the currently opened note in Vault mode was modified, reload it
    if (get().selectedNotePath === target.path) {
      if (target.action === "delete") {
        set({ selectedNotePath: null, selectedNoteContent: "", selectedNoteDirty: false });
      } else {
        await get().openNote(target.path);
      }
    }

    await get().refreshVault(vaultPath);
  },

  rejectChange: async (changeId: string) => {
    await tauriApi.updatePendingChangeStatus(changeId, "rejected");
    set((state) => {
      const remaining = state.pendingChanges.filter((c) => c.id !== changeId);
      const nextActive =
        state.activeChangeId === changeId
          ? remaining[0]?.id ?? null
          : state.activeChangeId;
      return {
        pendingChanges: remaining,
        activeChangeId: nextActive,
      };
    });
  },

  acceptAllChanges: async () => {
    const ids = get().pendingChanges.map((c) => c.id);
    for (const id of ids) {
      await get().acceptChange(id);
    }
  },

  rejectAllChanges: async () => {
    const ids = get().pendingChanges.map((c) => c.id);
    for (const id of ids) {
      await get().rejectChange(id);
    }
  },

  setActiveChangeId: (activeChangeId) => set({ activeChangeId }),
  setActiveRightMode: (activeRightMode) =>
    set({ activeRightMode, rightPanelCollapsed: false }),
  setLeftSidebarOpen: (leftSidebarOpen) => set({ leftSidebarOpen }),
  setRightSidebarOpen: (rightSidebarOpen) => set({ rightSidebarOpen }),
  toggleRightSidebar: () =>
    set((state) => ({ rightSidebarOpen: !state.rightSidebarOpen })),
  setRightSidebarWidth: (widthOrUpdater) =>
    set((state) => {
      const next =
        typeof widthOrUpdater === "function"
          ? widthOrUpdater(state.rightSidebarWidth)
          : widthOrUpdater;
      return next === state.rightSidebarWidth ? state : { rightSidebarWidth: next };
    }),
  persistRightSidebarWidth: () => {
    try {
      localStorage.setItem(
        RIGHT_SIDEBAR_STORAGE_KEY,
        String(get().rightSidebarWidth)
      );
    } catch {
      // ignore
    }
  },
  setRightPanelCollapsed: (rightPanelCollapsed) => set({ rightPanelCollapsed }),
  toggleFavoriteNote: (relPath: string) => {
    const curr = get().favoriteNotes;
    const next = curr.includes(relPath)
      ? curr.filter((p) => p !== relPath)
      : [...curr, relPath];
    try {
      localStorage.setItem("crysto:favorites", JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ favoriteNotes: next });
  },
  createNewNote: async (relPath: string) => {
    const { vaultPath, autoGitCommit } = useSettingsStore.getState().settings;
    if (!vaultPath) return;
    const clean = relPath.trim().endsWith(".md")
      ? relPath.trim()
      : `${relPath.trim()}.md`;
    const stem = clean.split("/").pop()?.replace(/\.md$/i, "") || "新笔记";
    const initialContent = `# ${stem}\n\n`;
    await tauriApi.applyNoteChange({
      vaultPath,
      relPath: clean,
      action: "create",
      content: initialContent,
      commitMessage: `create: ${clean}`,
      autoCommit: autoGitCommit,
    });
    await get().refreshVault(vaultPath);
    await get().openNote(clean);
  },

  moveNote: async (fromRelPath: string, targetDirRelPath: string) => {
    const { vaultPath, autoGitCommit } = useSettingsStore.getState().settings;
    if (!vaultPath) return null;

    const fileName = fromRelPath.split("/").pop();
    if (!fileName) return null;

    const cleanDir = targetDirRelPath.replace(/^\/+|\/+$/g, "");
    const toRelPath = cleanDir ? `${cleanDir}/${fileName}` : fileName;
    if (toRelPath === fromRelPath) return null;

    // Flush unsaved edits before moving the active note
    if (get().selectedNotePath === fromRelPath && get().selectedNoteDirty) {
      await get().saveSelectedNote();
    }

    const movedPath = await tauriApi.moveNote({
      vaultPath,
      fromRelPath,
      toRelPath,
      autoCommit: autoGitCommit,
    });

    // Keep favoriteNotes & active selectedNotePath in sync
    const favs = get().favoriteNotes;
    if (favs.includes(fromRelPath)) {
      const nextFavs = favs.map((p) => (p === fromRelPath ? movedPath : p));
      try {
        localStorage.setItem("crysto:favorites", JSON.stringify(nextFavs));
      } catch {
        // ignore
      }
      set({ favoriteNotes: nextFavs });
    }

    if (get().selectedNotePath === fromRelPath) {
      set({ selectedNotePath: movedPath });
    }

    await get().refreshVault(vaultPath);
    return movedPath;
  },

  openNote: async (relPath: string) => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) return;
    const content = await tauriApi.readNote(vaultPath, relPath);
    set({
      selectedNotePath: relPath,
      selectedNoteContent: content,
      selectedNoteDirty: false,
      activeRightMode: "vault",
    });
  },

  setSelectedNoteContent: (content: string) =>
    set({ selectedNoteContent: content, selectedNoteDirty: true }),

  saveSelectedNote: async () => {
    const { vaultPath, autoGitCommit } = useSettingsStore.getState().settings;
    const { selectedNotePath, selectedNoteContent } = get();
    if (!vaultPath || !selectedNotePath) return;

    await tauriApi.applyNoteChange({
      vaultPath,
      relPath: selectedNotePath,
      action: "update",
      content: selectedNoteContent,
      commitMessage: `edit: manual update ${selectedNotePath}`,
      autoCommit: autoGitCommit,
    });
    set({ selectedNoteDirty: false });
    await get().refreshGit(get().gitFilterPath);
  },

  refreshGit: async (filterPath?: string | null) => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) {
      set({ gitStatus: null, gitCommits: [] });
      return;
    }
    const nextFilter = filterPath === undefined ? get().gitFilterPath : filterPath;
    set({ gitLoading: true, gitFilterPath: nextFilter });
    try {
      const status = await tauriApi.gitStatus(vaultPath);
      let commits: GitCommitInfo[] = [];
      if (status.gitAvailable && status.isRepo && status.hasCommits) {
        commits = await tauriApi.gitLog(vaultPath, nextFilter ?? undefined, 80);
      }
      set({ gitStatus: status, gitCommits: commits, gitLoading: false });
    } catch (err) {
      console.error("Failed to refresh git:", err);
      set({ gitLoading: false });
    }
  },

  initGitRepo: async () => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) return;
    await tauriApi.gitInit(vaultPath);
    await get().refreshGit(get().gitFilterPath);
  },

  createManualSnapshot: async (message: string) => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) return null;
    const hash = await tauriApi.gitCommitSnapshot(vaultPath, message);
    await get().refreshGit(get().gitFilterPath);
    return hash;
  },

  restoreFileFromCommit: async (commitHash: string, relPath: string) => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) return;
    await tauriApi.gitRestoreFile(vaultPath, commitHash, relPath);
    if (get().selectedNotePath === relPath) {
      try {
        const content = await tauriApi.readNote(vaultPath, relPath);
        set({ selectedNoteContent: content, selectedNoteDirty: false });
      } catch {
        set({ selectedNotePath: null, selectedNoteContent: "", selectedNoteDirty: false });
      }
    }
    await get().refreshVault(vaultPath);
  },

  restoreVaultFromCommit: async (commitHash: string) => {
    const vaultPath = useSettingsStore.getState().settings.vaultPath;
    if (!vaultPath) return;
    await tauriApi.gitRestoreVault(vaultPath, commitHash);
    const currentPath = get().selectedNotePath;
    if (currentPath) {
      try {
        const content = await tauriApi.readNote(vaultPath, currentPath);
        set({ selectedNoteContent: content, selectedNoteDirty: false });
      } catch {
        set({ selectedNotePath: null, selectedNoteContent: "", selectedNoteDirty: false });
      }
    }
    await get().refreshVault(vaultPath);
  },
}));
