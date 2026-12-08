import { flushSync } from "react-dom";
import { create } from "zustand";
import type {
  AppSettings,
  GitAdvancedSettings,
  ModelAdvancedParams,
  ModelConfig,
  ReasoningEffort,
  ThemePreference,
  WritePermissionMode,
} from "../types/model";
import { tauriApi } from "../services/tauriApi";

const DEFAULT_GIT_ADVANCED: GitAdvancedSettings = {
  snapshotBeforeSend: false,
  commitTemplate: "crysto: {summary} · {date}",
  retentionDays: "90 天",
  rollbackBranchPrefix: "rescue/",
  remoteUrl: "",
  autoPush: false,
};

function loadGitAdvanced(): GitAdvancedSettings {
  try {
    const raw = localStorage.getItem("crysto:git-advanced");
    if (raw) return { ...DEFAULT_GIT_ADVANCED, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_GIT_ADVANCED;
}

function loadModelAdvancedMap(): Record<string, ModelAdvancedParams> {
  try {
    const raw = localStorage.getItem("crysto:model-advanced");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

function loadFavoriteModels(): string[] {
  try {
    const raw = localStorage.getItem("crysto:favorite-models");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

function loadReasoningEffortMap(): Record<string, ReasoningEffort> {
  try {
    const raw = localStorage.getItem("crysto:reasoning-effort");
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

function loadActiveSubModelId(): string | null {
  try {
    return localStorage.getItem("crysto:active-sub-model") || null;
  } catch {
    return null;
  }
}

export interface SavedVaultEntry {
  path: string;
  name: string;
}

function defaultVaultName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

function loadSavedVaults(): SavedVaultEntry[] {
  try {
    const raw = localStorage.getItem("crysto:saved-vaults");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (v): v is SavedVaultEntry =>
            typeof v?.path === "string" &&
            v.path.length > 0 &&
            typeof v?.name === "string"
        );
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function persistSavedVaults(list: SavedVaultEntry[]) {
  try {
    localStorage.setItem("crysto:saved-vaults", JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function makeModelKey(configId: string, modelId: string): string {
  return `${configId}::${modelId}`;
}

interface SettingsState {
  settings: AppSettings;
  gitAdvanced: GitAdvancedSettings;
  modelAdvancedMap: Record<string, ModelAdvancedParams>;
  favoriteModels: string[];
  reasoningEffortMap: Record<string, ReasoningEffort>;
  activeSubModelId: string | null;
  savedVaults: SavedVaultEntry[];
  models: ModelConfig[];
  isLoaded: boolean;
  settingsDialogOpen: boolean;
  writePermission: WritePermissionMode;

  loadAll: () => Promise<void>;
  setVaultPath: (path: string) => Promise<void>;
  removeSavedVault: (path: string) => void;
  renameSavedVault: (path: string, name: string) => void;
  setActiveModelId: (id: string | null) => Promise<void>;
  selectProviderModel: (configId: string, modelId: string) => Promise<void>;
  toggleFavoriteModel: (key: string) => void;
  setReasoningEffort: (key: string, effort: ReasoningEffort) => void;
  getActiveReasoningEffort: () => ReasoningEffort;
  setTheme: (theme: ThemePreference) => Promise<void>;
  setAutoGitCommit: (enabled: boolean) => Promise<void>;
  updateGitAdvanced: (patch: Partial<GitAdvancedSettings>) => void;
  setModelAdvanced: (modelId: string, params: ModelAdvancedParams) => void;
  setWritePermission: (mode: WritePermissionMode) => void;
  saveModel: (model: ModelConfig) => Promise<void>;
  removeModel: (id: string) => Promise<void>;
  setSettingsDialogOpen: (open: boolean) => void;
  getActiveModel: () => ModelConfig | null;
}

export function applyThemeMeta(theme: ThemePreference) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) return;
  if (theme === "system") {
    meta.content = "light dark";
    try {
      localStorage.removeItem("color-scheme");
    } catch {
      // ignore storage errors
    }
  } else {
    meta.content = theme;
    try {
      localStorage.setItem("color-scheme", theme);
    } catch {
      // ignore storage errors
    }
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: {
    vaultPath: "",
    activeModelId: null,
    theme: "system",
    autoGitCommit: true,
  },
  gitAdvanced: loadGitAdvanced(),
  modelAdvancedMap: loadModelAdvancedMap(),
  favoriteModels: loadFavoriteModels(),
  reasoningEffortMap: loadReasoningEffortMap(),
  activeSubModelId: loadActiveSubModelId(),
  savedVaults: loadSavedVaults(),
  models: [],
  isLoaded: false,
  settingsDialogOpen: false,
  writePermission: "ask",

  loadAll: async () => {
    const [settings, models] = await Promise.all([
      tauriApi.getSettings(),
      tauriApi.listModels(),
    ]);
    const validTheme: ThemePreference =
      settings.theme === "light" || settings.theme === "dark"
        ? settings.theme
        : "system";
    const normalized: AppSettings = { ...settings, theme: validTheme };
    applyThemeMeta(validTheme);

    // Ensure activeModelId points to an existing model if available
    let activeModelId = normalized.activeModelId;
    if (activeModelId && !models.some((m) => m.id === activeModelId)) {
      activeModelId = models[0]?.id ?? null;
    } else if (!activeModelId && models.length > 0) {
      activeModelId = models[0].id;
    }

    let savedVaults = get().savedVaults;
    if (
      normalized.vaultPath &&
      !savedVaults.some((v) => v.path === normalized.vaultPath)
    ) {
      savedVaults = [
        {
          path: normalized.vaultPath,
          name: defaultVaultName(normalized.vaultPath),
        },
        ...savedVaults,
      ];
      persistSavedVaults(savedVaults);
    }

    set({
      settings: { ...normalized, activeModelId },
      savedVaults,
      models,
      isLoaded: true,
    });
  },

  setVaultPath: async (vaultPath: string) => {
    const next = { ...get().settings, vaultPath };
    await tauriApi.saveSettings(next);
    let savedVaults = get().savedVaults;
    if (vaultPath && !savedVaults.some((v) => v.path === vaultPath)) {
      savedVaults = [
        ...savedVaults,
        { path: vaultPath, name: defaultVaultName(vaultPath) },
      ];
      persistSavedVaults(savedVaults);
    }
    set({ settings: next, savedVaults });
  },

  removeSavedVault: (path: string) => {
    const next = get().savedVaults.filter((v) => v.path !== path);
    persistSavedVaults(next);
    set({ savedVaults: next });
  },

  renameSavedVault: (path: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = get().savedVaults.map((v) =>
      v.path === path ? { ...v, name: trimmed } : v
    );
    persistSavedVaults(next);
    set({ savedVaults: next });
  },

  setActiveModelId: async (activeModelId: string | null) => {
    const next = { ...get().settings, activeModelId };
    await tauriApi.saveSettings(next);
    const target = get().models.find((m) => m.id === activeModelId);
    const subId = target?.modelId ?? null;
    try {
      if (subId) localStorage.setItem("crysto:active-sub-model", subId);
      else localStorage.removeItem("crysto:active-sub-model");
    } catch {
      // ignore
    }
    set({ settings: next, activeSubModelId: subId });
  },

  selectProviderModel: async (configId: string, modelId: string) => {
    const next = { ...get().settings, activeModelId: configId };
    await tauriApi.saveSettings(next);
    try {
      localStorage.setItem("crysto:active-sub-model", modelId);
    } catch {
      // ignore
    }
    set({ settings: next, activeSubModelId: modelId });
  },

  toggleFavoriteModel: (key: string) => {
    const curr = get().favoriteModels;
    const next = curr.includes(key)
      ? curr.filter((k) => k !== key)
      : [key, ...curr];
    try {
      localStorage.setItem("crysto:favorite-models", JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ favoriteModels: next });
  },

  setReasoningEffort: (key: string, effort: ReasoningEffort) => {
    const next = { ...get().reasoningEffortMap, [key]: effort };
    try {
      localStorage.setItem("crysto:reasoning-effort", JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ reasoningEffortMap: next });
  },

  getActiveReasoningEffort: () => {
    const active = get().getActiveModel();
    if (!active) return "none";
    const key = makeModelKey(active.id, active.modelId);
    return get().reasoningEffortMap[key] ?? "none";
  },

  setTheme: async (theme: ThemePreference) => {
    const prev = get().settings;
    if (prev.theme === theme) return;
    const next = { ...prev, theme };

    const root = document.documentElement;
    const applyDomUpdate = () => {
      applyThemeMeta(theme);
      flushSync(() => {
        set({ settings: next });
      });
    };

    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    root.setAttribute("data-theme-switching", "true");

    if (typeof document.startViewTransition === "function" && !reduceMotion) {
      const transition = document.startViewTransition(() => {
        applyDomUpdate();
      });
      transition.finished.finally(() => {
        root.removeAttribute("data-theme-switching");
      });
    } else {
      applyDomUpdate();
      window.requestAnimationFrame(() => {
        root.removeAttribute("data-theme-switching");
      });
    }

    await tauriApi.saveSettings(next);
  },

  setAutoGitCommit: async (autoGitCommit: boolean) => {
    const next = { ...get().settings, autoGitCommit };
    await tauriApi.saveSettings(next);
    set({ settings: next });
  },

  updateGitAdvanced: (patch: Partial<GitAdvancedSettings>) => {
    const next = { ...get().gitAdvanced, ...patch };
    try {
      localStorage.setItem("crysto:git-advanced", JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ gitAdvanced: next });
  },

  setModelAdvanced: (modelId: string, params: ModelAdvancedParams) => {
    const next = { ...get().modelAdvancedMap, [modelId]: params };
    try {
      localStorage.setItem("crysto:model-advanced", JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ modelAdvancedMap: next });
  },

  setWritePermission: (writePermission: WritePermissionMode) =>
    set({ writePermission }),

  saveModel: async (model: ModelConfig) => {
    await tauriApi.upsertModel(model);
    const models = await tauriApi.listModels();
    const { settings } = get();
    const activeModelId = settings.activeModelId ?? model.id;
    if (activeModelId !== settings.activeModelId) {
      const nextSettings = { ...settings, activeModelId };
      await tauriApi.saveSettings(nextSettings);
      set({ models, settings: nextSettings });
    } else {
      set({ models });
    }
  },

  removeModel: async (id: string) => {
    await tauriApi.deleteModel(id);
    const models = await tauriApi.listModels();
    const { settings } = get();
    if (settings.activeModelId === id) {
      const nextSettings = { ...settings, activeModelId: models[0]?.id ?? null };
      await tauriApi.saveSettings(nextSettings);
      set({ models, settings: nextSettings });
    } else {
      set({ models });
    }
  },

  setSettingsDialogOpen: (settingsDialogOpen: boolean) =>
    set({ settingsDialogOpen }),

  getActiveModel: () => {
    const { models, settings, activeSubModelId, modelAdvancedMap } = get();
    const base = !settings.activeModelId
      ? (models[0] ?? null)
      : (models.find((m) => m.id === settings.activeModelId) ?? models[0] ?? null);
    if (!base) return null;
    if (activeSubModelId) {
      const extra = modelAdvancedMap[base.id]?.extraModelIds ?? [];
      if (activeSubModelId === base.modelId || extra.includes(activeSubModelId)) {
        return { ...base, modelId: activeSubModelId, name: activeSubModelId };
      }
    }
    return base;
  },
}));
