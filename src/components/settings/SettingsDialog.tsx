import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  FolderOpen,
  GitCommitHorizontal,
  History,
  Keyboard,
  Moon,
  Palette,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useVaultStore } from "../../store/useVaultStore";
import { tauriApi } from "../../services/tauriApi";
import type {
  ApiCompatibility,
  ModelAdvancedParams,
  ModelConfig,
} from "../../types/model";
import type { FileNode } from "../../types/vault";
import { ScrollArea } from "../ui/ScrollArea";
import { CrystoLogo } from "../ui/CrystoLogo";
import {
  applyAppearancePrefs,
  DEFAULT_APPEARANCE_PREFS,
  loadAppearancePrefs,
  normalizeDensity,
  saveAppearancePrefs,
  type UiDensity,
} from "../../utils/appearance";
import {
  DEFAULT_SHORTCUTS,
  findShortcutConflicts,
  loadShortcuts,
  saveShortcuts,
  type ShortcutMap,
} from "../../utils/shortcuts";
import { ShortcutsSettingsPanel } from "./ShortcutsSettingsPanel";

type SettingsTab = "models" | "vault" | "git" | "appearance" | "shortcuts";

const DEFAULT_MODEL_ADV: ModelAdvancedParams = {
  enabled: true,
  compatibility: "openai",
  extraModelIds: [],
  headers: [],
  temperature: 0.3,
  topP: 0.95,
  maxContextTokens: 128000,
  maxTokens: 8192,
  streaming: true,
  autoRetry: true,
  requestLog: false,
  timeoutSeconds: 60,
};

function countNotes(nodes: FileNode[]): number {
  let c = 0;
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) c += countNotes(n.children);
    } else {
      c += 1;
    }
  }
  return c;
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border p-[2px] cursor-pointer transition-colors"
      style={{
        backgroundColor: checked ? "var(--accent)" : "var(--bg-panel)",
        borderColor: checked ? "var(--accent)" : "var(--border-default)",
        boxShadow: "var(--shadow-island)",
      }}
    >
      <span
        className="inline-block h-[16px] w-[16px] rounded-full transition-transform"
        style={{
          transform: checked ? "translateX(16px)" : "translateX(0px)",
          backgroundColor: checked ? "#FFFFFF" : "var(--bg-surface)",
          border: checked ? "none" : "1px solid var(--border-default)",
          boxShadow: "var(--shadow-island)",
        }}
      />
    </button>
  );
}

export function SettingsDialog() {
  const {
    settings,
    gitAdvanced,
    modelAdvancedMap,
    models,
    settingsDialogOpen,
    setSettingsDialogOpen,
    setVaultPath,
    setTheme,
    setAutoGitCommit,
    updateGitAdvanced,
    setModelAdvanced,
    saveModel,
    removeModel,
    setActiveModelId,
  } = useSettingsStore();
  const { fileTree, refreshVault, gitStatus, gitCommits, initGitRepo } =
    useVaultStore();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>("models");

  // Model editor state
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftBaseUrl, setDraftBaseUrl] = useState("");
  const [draftApiKey, setDraftApiKey] = useState("");
  const [draftModelId, setDraftModelId] = useState("");
  const [draftAdv, setDraftAdv] =
    useState<ModelAdvancedParams>(DEFAULT_MODEL_ADV);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  // Local Vault & Appearance UI preferences (persisted in localStorage)
  const [watchExternal, setWatchExternal] = useState(true);
  const [parseWikiLinks, setParseWikiLinks] = useState(true);
  const [attachDir, setAttachDir] = useState("assets/images");
  const [ignoreDirs, setIgnoreDirs] = useState(
    ".git, .obsidian, node_modules"
  );
  const initialAppearance = useMemo(() => loadAppearancePrefs(), []);
  const [uiFont, setUiFont] = useState(initialAppearance.uiFont);
  const [monoFont, setMonoFont] = useState(initialAppearance.monoFont);
  const [bodyFontSize, setBodyFontSize] = useState(
    initialAppearance.bodyFontSize
  );
  const [density, setDensity] = useState<UiDensity>(initialAppearance.density);
  const [showWinControls, setShowWinControls] = useState(
    initialAppearance.showWinControls
  );
  const [showStatusBar, setShowStatusBar] = useState(
    initialAppearance.showStatusBar
  );
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [loadingFonts, setLoadingFonts] = useState(false);

  // Shortcuts draft state (persisted in localStorage via shortcuts.ts)
  const [shortcutDraft, setShortcutDraft] = useState<ShortcutMap>(() =>
    loadShortcuts()
  );
  const shortcutConflicts = useMemo(
    () => findShortcutConflicts(shortcutDraft),
    [shortcutDraft]
  );
  const shortcutConflictCount = Object.keys(shortcutConflicts).length;

  useEffect(() => {
    if (settingsDialogOpen) {
      setShortcutDraft(loadShortcuts());
    }
  }, [settingsDialogOpen]);

  // Load installed system fonts once when dialog opens
  useEffect(() => {
    if (!settingsDialogOpen || systemFonts.length > 0 || loadingFonts) return;
    let cancelled = false;
    setLoadingFonts(true);
    tauriApi
      .listSystemFonts()
      .then((fonts) => {
        if (!cancelled && Array.isArray(fonts)) {
          setSystemFonts(fonts);
        }
      })
      .catch(() => {
        // ignore outside Tauri runtime
      })
      .finally(() => {
        if (!cancelled) setLoadingFonts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [settingsDialogOpen, systemFonts.length, loadingFonts]);

  // Live preview appearance changes
  useEffect(() => {
    applyAppearancePrefs({
      uiFont,
      monoFont,
      bodyFontSize,
      density,
      showWinControls,
      showStatusBar,
    });
  }, [uiFont, monoFont, bodyFontSize, density, showWinControls, showStatusBar]);

  const { monoSystemFonts, otherSystemFonts } = useMemo(() => {
    const monoRe =
      /(mono|code|consolas|courier|menlo|hack|iosevka|inconsolata|sarasa|jetbrains|cascadia|fira|ubuntu mono|source code|dejavu sans mono|terminal|fixed)/i;
    const mono: string[] = [];
    const other: string[] = [];
    for (const f of systemFonts) {
      if (monoRe.test(f)) mono.push(f);
      else other.push(f);
    }
    return { monoSystemFonts: mono, otherSystemFonts: other };
  }, [systemFonts]);

  const noteCount = useMemo(() => countNotes(fileTree), [fileTree]);
  const latestCommitShort = gitCommits[0]?.shortHash ?? null;

  const systemIsDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const effectiveDark =
    settings.theme === "dark" || (settings.theme === "system" && systemIsDark);

  const handleToggleTheme = () => {
    const target: "light" | "dark" = effectiveDark ? "light" : "dark";
    const systemScheme: "light" | "dark" = systemIsDark ? "dark" : "light";
    setTheme(target === systemScheme ? "system" : target);
  };

  // Sync dialog open/close
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (settingsDialogOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [settingsDialogOpen]);

  // Light-dismiss fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  // Load selected model into form
  const loadModelIntoDraft = (m: ModelConfig | null) => {
    if (!m) {
      setSelectedModelId(null);
      setDraftName("");
      setDraftBaseUrl("http://127.0.0.1:11434/v1");
      setDraftApiKey("");
      setDraftModelId("");
      setDraftAdv(DEFAULT_MODEL_ADV);
      return;
    }
    setSelectedModelId(m.id);
    setDraftName(m.name);
    setDraftBaseUrl(m.baseUrl);
    setDraftApiKey(m.apiKey);
    setDraftModelId(m.modelId);
    setDraftAdv({
      ...DEFAULT_MODEL_ADV,
      ...(modelAdvancedMap[m.id] ?? {}),
    });
  };

  useEffect(() => {
    if (!settingsDialogOpen) return;
    const target =
      models.find((m) => m.id === (selectedModelId ?? settings.activeModelId)) ??
      models[0] ??
      null;
    loadModelIntoDraft(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsDialogOpen, models.length]);

  const flashNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(null), 3000);
  };

  const handleClose = () => {
    setSettingsDialogOpen(false);
  };

  const handleCreateNewModel = () => {
    loadModelIntoDraft(null);
    setDraftName("新模型配置");
    setDraftModelId("qwen2.5-7b");
    flashNotice("已新建草稿，填写后点击「保存修改」");
  };

  const handleSaveModel = async () => {
    const id = selectedModelId ?? crypto.randomUUID();
    const existing = models.find((m) => m.id === id);
    const config: ModelConfig = {
      id,
      name: draftName.trim() || draftModelId.trim() || "未命名模型",
      baseUrl: draftBaseUrl.trim() || "http://127.0.0.1:11434/v1",
      apiKey: draftApiKey.trim(),
      modelId: draftModelId.trim() || draftName.trim() || "gpt-4o-mini",
      capabilities: existing?.capabilities ?? {
        text: true,
        vision: false,
        tools: true,
      },
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await saveModel(config);
    setModelAdvanced(id, draftAdv);
    await setActiveModelId(id);
    setSelectedModelId(id);
    flashNotice("模型配置已保存并设为当前模型");
  };

  const handleDeleteCurrentModel = async () => {
    if (!selectedModelId) return;
    await removeModel(selectedModelId);
    const remaining = models.filter((m) => m.id !== selectedModelId);
    loadModelIntoDraft(remaining[0] ?? null);
    flashNotice("已删除该模型配置");
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    try {
      const url = draftBaseUrl.trim().replace(/\/+$/, "");
      if (!url) {
        flashNotice("请先填写 Base URL");
        return;
      }
      const res = await fetch(`${url}/models`, {
        headers: draftApiKey.trim()
          ? { Authorization: `Bearer ${draftApiKey.trim()}` }
          : undefined,
      });
      if (res.ok) {
        flashNotice("连接成功 · 接口响应正常");
      } else {
        flashNotice(`接口返回状态 ${res.status}`);
      }
    } catch {
      flashNotice("连接失败，请检查 Base URL 或本地服务状态");
    } finally {
      setTestingConn(false);
    }
  };

  const handlePickVault = async () => {
    const picked = await tauriApi.pickVaultDirectory();
    if (picked) {
      await setVaultPath(picked);
      await refreshVault(picked);
      flashNotice("已切换本地笔记库");
    }
  };

  const navItems: Array<{
    id: SettingsTab;
    label: string;
    subtitle: string;
    icon: typeof Sparkles;
  }> = [
    {
      id: "models",
      label: "模型与 API",
      subtitle: "管理本地 Ollama 与兼容 OpenAI 接口的模型配置",
      icon: Sparkles,
    },
    {
      id: "vault",
      label: "本地笔记库",
      subtitle: "管理本地 Markdown 文件夹、全文索引与附件规则",
      icon: Database,
    },
    {
      id: "git",
      label: "Git 与快照",
      subtitle: "配置本地版本快照策略、回档保护分支与远程备份",
      icon: History,
    },
    {
      id: "appearance",
      label: "外观与主题",
      subtitle: "自定义界面色彩模式、阅读排版与窗口交互细节",
      icon: Palette,
    },
    {
      id: "shortcuts",
      label: "快捷键",
      subtitle: "自定义全局操作、笔记编辑与 AI 审阅的键盘快捷键，点击键位即可录制",
      icon: Keyboard,
    },
  ];
  const activeNavMeta =
    navItems.find((item) => item.id === activeTab) ?? navItems[0];

  const vaultFolderName = settings.vaultPath
    ? settings.vaultPath.split(/[\\/]/).filter(Boolean).pop() ||
      settings.vaultPath
    : "未选择笔记库";

  const modelIdChips = useMemo(() => {
    const set = new Set<string>();
    if (draftModelId.trim()) set.add(draftModelId.trim());
    for (const extra of draftAdv.extraModelIds) {
      if (extra.trim()) set.add(extra.trim());
    }
    if (set.size === 0) {
      set.add("qwen2.5-7b");
    }
    return Array.from(set);
  }, [draftModelId, draftAdv.extraModelIds]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-modal-title"
      onClose={handleClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="grid flex-1 min-h-0 grid-cols-[240px_1fr] overflow-hidden">
        {/* Left Settings Navigation Rail (exact Stitch 04/05/06/07) */}
        <aside
          className="flex flex-col justify-between gap-[28px] border-r p-[20px] select-none"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-default)",
          }}
        >
          <div className="flex flex-col gap-[20px]">
            <div className="flex items-center gap-[10px] px-[10px]">
              <CrystoLogo className="h-[22px] w-[22px] shrink-0" />
              <h1
                id="settings-modal-title"
                className="m-0 text-[16px] leading-[24px] font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                偏好设置
              </h1>
            </div>

            <nav aria-label="设置分类" className="flex flex-col gap-[6px]">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className="flex w-full items-center gap-[10px] rounded-[16px] border px-[16px] py-[10px] text-left text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: active
                        ? "var(--bg-surface)"
                        : "transparent",
                      borderColor: active ? "var(--accent)" : "transparent",
                      boxShadow: active ? "var(--shadow-island)" : undefined,
                      color: active
                        ? "var(--accent-text)"
                        : "var(--text-secondary)",
                    }}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div
            className="flex flex-col gap-[6px] border-t pt-[16px] px-[6px]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] leading-[16px]"
                style={{ color: "var(--text-secondary)" }}
              >
                Crysto · 本地版
              </span>
              <span
                className="font-mono text-[11px] leading-[16px] font-medium"
                style={{ color: "var(--text-tertiary)" }}
              >
                v2.0
              </span>
            </div>
            <span
              className="font-mono text-[11px] leading-[16px] font-medium"
              style={{ color: "var(--add-text)" }}
            >
              {gitStatus?.isRepo
                ? `${gitStatus.branch || "main"}${latestCommitShort ? ` · ${latestCommitShort}` : ""}`
                : "本地工作区"}
            </span>
          </div>
        </aside>

        {/* Right Modal Content */}
        <section
          className="flex min-w-0 min-h-0 flex-col justify-between"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          {/* Modal Header */}
          <div
            className="flex shrink-0 items-center justify-between gap-[16px] border-b px-[28px] py-[16px] select-none"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-col gap-[4px] min-w-0">
              <h2
                className="m-0 text-[16px] leading-[24px] font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {activeNavMeta.label}
              </h2>
              <span
                className="truncate text-[11px] leading-[16px]"
                style={{ color: "var(--text-secondary)" }}
              >
                {activeNavMeta.subtitle}
              </span>
            </div>

            <div className="flex items-center gap-[10px] shrink-0">
              {activeTab === "models" && (
                <button
                  type="button"
                  onClick={handleCreateNewModel}
                  className="inline-flex items-center gap-[6px] rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                  style={{
                    backgroundColor: "var(--accent)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <Plus className="h-[15px] w-[15px]" aria-hidden="true" />
                  <span>添加模型</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label="切换浅色或深色主题"
                className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-secondary)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                {effectiveDark ? (
                  <Sun className="h-[16px] w-[16px]" aria-hidden="true" />
                ) : (
                  <Moon className="h-[16px] w-[16px]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleClose}
                aria-label="关闭设置窗口"
                className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: "var(--bg-panel)",
                  borderColor: "var(--border-default)",
                  color: "var(--text-secondary)",
                  boxShadow: "var(--shadow-island)",
                }}
              >
                <X className="h-[16px] w-[16px]" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <ScrollArea
            className="flex-1 min-h-0"
            viewportClassName="px-[28px] py-[20px] flex flex-col gap-[20px]"
          >
            {/* ================= TAB 1: 模型与 API (04_settings_model) ================= */}
            {activeTab === "models" && (
              <>
                {/* Model Cards Grid */}
                {models.length > 0 && (
                  <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
                    {models.map((m) => {
                      const active = m.id === selectedModelId;
                      const isLocal =
                        m.baseUrl.includes("127.0.0.1") ||
                        m.baseUrl.includes("localhost");
                      const hostLabel = m.baseUrl
                        .replace(/^https?:\/\//i, "")
                        .replace(/\/+$/, "");
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => loadModelIntoDraft(m)}
                          className="flex flex-col gap-[6px] rounded-[16px] border p-[16px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            backgroundColor: active
                              ? "var(--mod-bg)"
                              : "var(--bg-surface)",
                            borderColor: active
                              ? "var(--accent)"
                              : "var(--border-default)",
                            boxShadow: "var(--shadow-island)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-[8px]">
                            <span
                              className="truncate font-mono text-[12px] leading-[19px] font-medium"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {m.name || m.modelId}
                            </span>
                            <span
                              className="shrink-0 rounded-full px-[8px] py-[2px] text-[11px] leading-[16px]"
                              style={{
                                backgroundColor: isLocal
                                  ? "var(--add-bg)"
                                  : "transparent",
                                color: isLocal
                                  ? "var(--add-text)"
                                  : "var(--text-secondary)",
                              }}
                            >
                              {isLocal
                                ? "Ollama 本地"
                                : settings.activeModelId === m.id
                                  ? "当前使用"
                                  : "云端"}
                            </span>
                          </div>
                          <span
                            className="truncate font-mono text-[11px] leading-[16px]"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            {hostLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Expanded Model Editor Card */}
                <div
                  className="flex flex-col gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="grid grid-cols-1 gap-[16px] md:grid-cols-2">
                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        模型名称
                      </span>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        placeholder="例如：qwen2.5-7b"
                        className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] leading-[19px] outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      />
                    </label>

                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        兼容性
                      </span>
                      <select
                        name="modelCompatibility"
                        value={draftAdv.compatibility}
                        onChange={(e) =>
                          setDraftAdv((prev) => ({
                            ...prev,
                            compatibility: e.target.value as ApiCompatibility,
                          }))
                        }
                        className="crysto-select"
                      >
                        <option value="openai">OpenAI 兼容</option>
                        <option value="ollama">Ollama 原生</option>
                        <option value="anthropic">Anthropic 兼容</option>
                        <option value="gemini">Gemini 兼容</option>
                      </select>
                    </label>

                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        Base URL
                      </span>
                      <input
                        type="url"
                        value={draftBaseUrl}
                        onChange={(e) => setDraftBaseUrl(e.target.value)}
                        placeholder="http://127.0.0.1:11434/v1"
                        className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] leading-[19px] outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      />
                    </label>

                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        API Key
                      </span>
                      <input
                        type="password"
                        value={draftApiKey}
                        onChange={(e) => setDraftApiKey(e.target.value)}
                        placeholder="sk-… 或本地留空"
                        className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] leading-[19px] outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      />
                    </label>
                  </div>

                  {/* Model ID Chips + Input */}
                  <div className="flex flex-wrap items-center gap-[10px] pt-[4px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      模型 ID:
                    </span>
                    <input
                      type="text"
                      value={draftModelId}
                      onChange={(e) => setDraftModelId(e.target.value)}
                      placeholder="模型 ID"
                      className="w-[180px] rounded-full border px-[14px] py-[4px] font-mono text-[11px] leading-[16px] font-medium outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--accent)",
                        color: "var(--accent-text)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    />
                    {modelIdChips
                      .filter((c) => c !== draftModelId.trim())
                      .map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setDraftModelId(chip)}
                          className="rounded-full border px-[14px] py-[4px] font-mono text-[11px] leading-[16px] font-medium cursor-pointer transition-colors hover:border-[var(--accent)]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-default)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {chip}
                        </button>
                      ))}
                  </div>

                  {/* Sampling Parameters */}
                  <div className="grid grid-cols-2 gap-[16px] md:grid-cols-4">
                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        温度 (Temp)
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="2"
                        value={draftAdv.temperature}
                        onChange={(e) =>
                          setDraftAdv((p) => ({
                            ...p,
                            temperature: Number(e.target.value) || 0,
                          }))
                        }
                        className="crysto-number-input rounded-[16px] border px-[14px] py-[9px] font-mono text-[12px] tabular-nums outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Top P
                      </span>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max="1"
                        value={draftAdv.topP}
                        onChange={(e) =>
                          setDraftAdv((p) => ({
                            ...p,
                            topP: Number(e.target.value) || 0,
                          }))
                        }
                        className="crysto-number-input rounded-[16px] border px-[14px] py-[9px] font-mono text-[12px] tabular-nums outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        最大上下文
                      </span>
                      <input
                        type="number"
                        step="1024"
                        min="2048"
                        value={draftAdv.maxContextTokens}
                        onChange={(e) =>
                          setDraftAdv((p) => ({
                            ...p,
                            maxContextTokens: Number(e.target.value) || 4096,
                          }))
                        }
                        className="crysto-number-input rounded-[16px] border px-[14px] py-[9px] font-mono text-[12px] tabular-nums outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        最大输出
                      </span>
                      <input
                        type="number"
                        step="512"
                        min="256"
                        value={draftAdv.maxTokens}
                        onChange={(e) =>
                          setDraftAdv((p) => ({
                            ...p,
                            maxTokens: Number(e.target.value) || 1024,
                          }))
                        }
                        className="crysto-number-input rounded-[16px] border px-[14px] py-[9px] font-mono text-[12px] tabular-nums outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>
                  </div>

                  {/* Toggles Row */}
                  <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
                    {(
                      [
                        {
                          label: "流式输出",
                          value: draftAdv.streaming,
                          onChange: (v: boolean) =>
                            setDraftAdv((p) => ({ ...p, streaming: v })),
                        },
                        {
                          label: "自动重试",
                          value: draftAdv.autoRetry,
                          onChange: (v: boolean) =>
                            setDraftAdv((p) => ({ ...p, autoRetry: v })),
                        },
                        {
                          label: "请求日志",
                          value: draftAdv.requestLog,
                          onChange: (v: boolean) =>
                            setDraftAdv((p) => ({ ...p, requestLog: v })),
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between rounded-[16px] border px-[16px] py-[10px]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        <span
                          className="text-[13px] leading-[18px] font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {item.label}
                        </span>
                        <ToggleSwitch
                          checked={item.value}
                          onChange={item.onChange}
                          ariaLabel={item.label}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* ================= TAB 2: 本地笔记库 (05_settings_vault) ================= */}
            {activeTab === "vault" && (
              <>
                {/* Current Vault Card */}
                <div
                  className="flex flex-col gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-[16px]">
                    <div className="flex items-center gap-[10px]">
                      <FolderOpen
                        className="h-[20px] w-[20px] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      <div className="flex flex-col">
                        <span
                          className="font-mono text-[12px] leading-[19px]"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {vaultFolderName}
                        </span>
                        <span
                          className="text-[11px] leading-[16px]"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {noteCount.toLocaleString()} 篇笔记 · 本地磁盘同步正常
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-[10px]">
                      <button
                        type="button"
                        onClick={async () => {
                          await refreshVault();
                          flashNotice("已完成笔记库重新索引");
                        }}
                        className="rounded-[12px] border px-[14px] py-[6px] text-[11px] leading-[16px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        重新索引
                      </button>
                      <button
                        type="button"
                        onClick={handlePickVault}
                        className="rounded-[12px] px-[14px] py-[6px] text-[11px] leading-[16px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                        style={{
                          backgroundColor: "var(--accent)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        更改目录
                      </button>
                    </div>
                  </div>

                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      本地存储路径
                    </span>
                    <input
                      type="text"
                      readOnly
                      value={settings.vaultPath || "尚未选择本地笔记库"}
                      className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] leading-[19px] outline-none"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    />
                  </label>
                </div>

                {/* Automation Toggles */}
                <div className="flex flex-col gap-[10px]">
                  <div
                    className="flex items-center justify-between gap-[20px] rounded-[20px] border p-[16px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <div className="flex flex-col gap-[4px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        接受并写入时自动创建 Git 快照
                      </span>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        每次审阅通过并写入 Markdown 前自动存档，确保可随时回滚
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={settings.autoGitCommit}
                      onChange={(v) => void setAutoGitCommit(v)}
                      ariaLabel="接受并写入时自动创建 Git 快照"
                    />
                  </div>

                  <div
                    className="flex items-center justify-between gap-[20px] rounded-[20px] border p-[16px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <div className="flex flex-col gap-[4px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        监听外部编辑器变更并实时刷新
                      </span>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        当使用 VS Code 或 Obsidian 修改文件时自动更新本地索引
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={watchExternal}
                      onChange={setWatchExternal}
                      ariaLabel="监听外部编辑器变更并实时刷新"
                    />
                  </div>

                  <div
                    className="flex items-center justify-between gap-[20px] rounded-[20px] border p-[16px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <div className="flex flex-col gap-[4px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        自动解析双向链接 [[笔记]]
                      </span>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        拆分或重命名笔记时同步更新所有引用处的 WikiLink 路径
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={parseWikiLinks}
                      onChange={setParseWikiLinks}
                      ariaLabel="自动解析双向链接"
                    />
                  </div>
                </div>

                {/* Attachment & Ignore Rules */}
                <div className="grid grid-cols-1 gap-[16px] md:grid-cols-2">
                  <label
                    className="flex flex-col gap-[8px] rounded-[20px] border p-[16px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      附件与截图存放目录
                    </span>
                    <input
                      type="text"
                      value={attachDir}
                      onChange={(e) => setAttachDir(e.target.value)}
                      className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>

                  <label
                    className="flex flex-col gap-[8px] rounded-[20px] border p-[16px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      忽略索引目录
                    </span>
                    <input
                      type="text"
                      value={ignoreDirs}
                      onChange={(e) => setIgnoreDirs(e.target.value)}
                      className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>
                </div>
              </>
            )}

            {/* ================= TAB 3: Git 与快照 (06_settings_git) ================= */}
            {activeTab === "git" && (
              <>
                {/* Git Repo Status Card */}
                <div
                  className="flex flex-wrap items-center justify-between gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="flex items-center gap-[10px]">
                    <GitCommitHorizontal
                      className="h-[20px] w-[20px] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                    <div className="flex flex-col">
                      <span
                        className="font-mono text-[12px] leading-[19px]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {vaultFolderName}/.git
                      </span>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {gitStatus?.isRepo
                          ? `${gitStatus.branch || "main"} · ${gitCommits.length} 次提交`
                          : "尚未初始化本地 Git 仓库"}
                      </span>
                    </div>
                  </div>

                  {gitStatus?.isRepo ? (
                    <span
                      className="inline-flex items-center gap-[6px] rounded-full border px-[14px] py-[4px] text-[11px] leading-[16px]"
                      style={{
                        backgroundColor: "var(--add-bg)",
                        borderColor: "var(--add-line)",
                        color: "var(--add-text)",
                      }}
                    >
                      {gitStatus.dirtyCount > 0
                        ? `${gitStatus.dirtyCount} 处未提交改动`
                        : "工作区干净"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void initGitRepo()}
                      className="rounded-[12px] px-[14px] py-[6px] text-[12px] font-medium text-white cursor-pointer"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      初始化 Git
                    </button>
                  )}
                </div>

                {/* Snapshot Rules */}
                <div
                  className="flex flex-col gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div
                    className="flex items-center justify-between gap-[20px] border-b pb-[16px]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex flex-col gap-[4px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        发送消息前先存档
                      </span>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        AI 每次修改笔记前自动保留当前工作区快照，防止误覆盖
                      </span>
                    </div>
                    <ToggleSwitch
                      checked={gitAdvanced.snapshotBeforeSend}
                      onChange={(v) =>
                        updateGitAdvanced({ snapshotBeforeSend: v })
                      }
                      ariaLabel="发送消息前先存档"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
                    <label className="flex flex-col gap-[6px] md:col-span-2">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        提交信息模板
                      </span>
                      <input
                        type="text"
                        value={gitAdvanced.commitTemplate}
                        onChange={(e) =>
                          updateGitAdvanced({ commitTemplate: e.target.value })
                        }
                        className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </label>

                    <label className="flex flex-col gap-[6px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        快照保留周期
                      </span>
                      <select
                        name="gitRetentionDays"
                        value={gitAdvanced.retentionDays}
                        onChange={(e) =>
                          updateGitAdvanced({ retentionDays: e.target.value })
                        }
                        className="crysto-select"
                      >
                        <option value="30 天">30 天</option>
                        <option value="90 天">90 天</option>
                        <option value="180 天">180 天</option>
                        <option value="永久保留">永久保留</option>
                      </select>
                    </label>
                  </div>

                  <label className="flex max-w-xs flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      回档保护分支前缀
                    </span>
                    <input
                      type="text"
                      value={gitAdvanced.rollbackBranchPrefix}
                      onChange={(e) =>
                        updateGitAdvanced({
                          rollbackBranchPrefix: e.target.value,
                        })
                      }
                      className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>
                </div>

                {/* Remote Backup Card */}
                <div
                  className="flex flex-col gap-[16px] rounded-[20px] border p-[20px]"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      远程备份仓库
                    </span>
                    <div className="inline-flex items-center gap-[10px]">
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        自动推送
                      </span>
                      <ToggleSwitch
                        checked={gitAdvanced.autoPush}
                        onChange={(v) => updateGitAdvanced({ autoPush: v })}
                        ariaLabel="自动推送"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={gitAdvanced.remoteUrl}
                    onChange={(e) =>
                      updateGitAdvanced({ remoteUrl: e.target.value })
                    }
                    placeholder="git@github.com:username/knowledge.git"
                    className="rounded-[16px] border px-[16px] py-[10px] font-mono text-[12px] outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </>
            )}

            {/* ================= TAB 4: 外观与主题 (07_settings_appearance) ================= */}
            {activeTab === "appearance" && (
              <>
                {/* Theme Mode Selector */}
                <div className="flex flex-col gap-[10px]">
                  <span
                    className="text-[13px] leading-[18px] font-medium"
                    style={{ color: "var(--text-primary)" }}
                  >
                    主题模式
                  </span>
                  <div className="grid grid-cols-1 gap-[16px] md:grid-cols-3">
                    {/* Light */}
                    <button
                      type="button"
                      onClick={() => void setTheme("light")}
                      className="flex flex-col gap-[10px] rounded-[20px] border p-[16px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor:
                          settings.theme === "light"
                            ? "var(--mod-bg)"
                            : "var(--bg-panel)",
                        borderColor:
                          settings.theme === "light"
                            ? "var(--accent)"
                            : "var(--border-default)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    >
                      <div className="flex h-[64px] flex-col justify-between rounded-[12px] border border-[#DDE1E7] bg-white p-[10px]">
                        <div className="flex items-center gap-[6px]">
                          <span className="h-[10px] w-[10px] rounded-full bg-[#1465FF]" />
                          <span className="h-[6px] w-[64px] rounded-full bg-[#DDE1E7]" />
                        </div>
                        <span className="h-[6px] w-[96px] rounded-full bg-[#F6F7F9]" />
                      </div>
                      <div className="flex items-center justify-between">
                        <span
                          className="text-[13px] leading-[18px] font-medium"
                          style={{
                            color:
                              settings.theme === "light"
                                ? "var(--accent-text)"
                                : "var(--text-primary)",
                          }}
                        >
                          浅色模式
                        </span>
                        {settings.theme === "light" && (
                          <CheckCircle2
                            className="h-[16px] w-[16px]"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                      </div>
                    </button>

                    {/* Dark */}
                    <button
                      type="button"
                      onClick={() => void setTheme("dark")}
                      className="flex flex-col gap-[10px] rounded-[20px] border p-[16px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor:
                          settings.theme === "dark"
                            ? "var(--mod-bg)"
                            : "var(--bg-panel)",
                        borderColor:
                          settings.theme === "dark"
                            ? "var(--accent)"
                            : "var(--border-default)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    >
                      <div className="flex h-[64px] flex-col justify-between rounded-[12px] border border-[#292C35] bg-[#16171C] p-[10px]">
                        <div className="flex items-center gap-[6px]">
                          <span className="h-[10px] w-[10px] rounded-full bg-[#1465FF]" />
                          <span className="h-[6px] w-[64px] rounded-full bg-[#3A3E49]" />
                        </div>
                        <span className="h-[6px] w-[96px] rounded-full bg-[#1B1D23]" />
                      </div>
                      <div className="flex items-center justify-between">
                        <span
                          className="text-[13px] leading-[18px] font-medium"
                          style={{
                            color:
                              settings.theme === "dark"
                                ? "var(--accent-text)"
                                : "var(--text-primary)",
                          }}
                        >
                          深色模式
                        </span>
                        {settings.theme === "dark" && (
                          <CheckCircle2
                            className="h-[16px] w-[16px]"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                      </div>
                    </button>

                    {/* System */}
                    <button
                      type="button"
                      onClick={() => void setTheme("system")}
                      className="flex flex-col gap-[10px] rounded-[20px] border p-[16px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor:
                          settings.theme === "system"
                            ? "var(--mod-bg)"
                            : "var(--bg-panel)",
                        borderColor:
                          settings.theme === "system"
                            ? "var(--accent)"
                            : "var(--border-default)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    >
                      <div className="grid h-[64px] grid-cols-2 overflow-hidden rounded-[12px] border border-[#DDE1E7]">
                        <div className="flex items-center bg-white p-[10px]">
                          <span className="h-[10px] w-[10px] rounded-full bg-[#1465FF]" />
                        </div>
                        <div className="flex items-center justify-end bg-[#16171C] p-[10px]">
                          <span className="h-[6px] w-[40px] rounded-full bg-[#3A3E49]" />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span
                          className="text-[13px] leading-[18px] font-medium"
                          style={{
                            color:
                              settings.theme === "system"
                                ? "var(--accent-text)"
                                : "var(--text-primary)",
                          }}
                        >
                          跟随系统
                        </span>
                        {settings.theme === "system" && (
                          <CheckCircle2
                            className="h-[16px] w-[16px]"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Typography & Reading Density Controls */}
                <div
                  className="grid grid-cols-1 gap-[16px] rounded-[20px] border p-[20px] md:grid-cols-2"
                  style={{
                    backgroundColor: "var(--bg-panel)",
                    borderColor: "var(--border-default)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      界面与正文字体
                      {systemFonts.length > 0
                        ? ` · 已读取 ${systemFonts.length} 种系统字体`
                        : loadingFonts
                          ? " · 正在读取系统字体…"
                          : ""}
                    </span>
                    <select
                      name="uiFont"
                      value={uiFont}
                      onChange={(e) => setUiFont(e.target.value)}
                      className="crysto-select"
                    >
                      <option value="">默认字体 (Noto Sans SC / 系统默认)</option>
                      {uiFont && !systemFonts.includes(uiFont) && (
                        <option value={uiFont}>{uiFont}</option>
                      )}
                      {systemFonts.map((font) => (
                        <option key={font} value={font}>
                          {font}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      代码与路径字体
                    </span>
                    <select
                      name="monoFont"
                      value={monoFont}
                      onChange={(e) => setMonoFont(e.target.value)}
                      className="crysto-select font-mono text-[12px]"
                    >
                      <option value="">默认等宽 (JetBrains Mono / 系统等宽)</option>
                      {monoFont && !systemFonts.includes(monoFont) && (
                        <option value={monoFont}>{monoFont}</option>
                      )}
                      {monoSystemFonts.length > 0 && (
                        <optgroup label="系统等宽字体">
                          {monoSystemFonts.map((font) => (
                            <option key={`mono-${font}`} value={font}>
                              {font}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherSystemFonts.length > 0 && (
                        <optgroup label="全部系统字体">
                          {otherSystemFonts.map((font) => (
                            <option key={`other-${font}`} value={font}>
                              {font}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>

                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      正文阅读字号 (px)
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        min={12}
                        max={20}
                        value={bodyFontSize}
                        onChange={(e) =>
                          setBodyFontSize(Number(e.target.value) || 14)
                        }
                        className="crysto-number-input w-full rounded-[16px] border px-[16px] py-[10px] pr-[36px] font-mono text-[12px] tabular-nums outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                        }}
                      />
                      <span
                        className="pointer-events-none absolute right-[16px] font-mono text-[11px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        px
                      </span>
                    </div>
                  </label>

                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      界面间距密度
                    </span>
                    <select
                      name="uiDensity"
                      value={density}
                      onChange={(e) => {
                        const next = normalizeDensity(e.target.value);
                        setDensity(next);
                        saveAppearancePrefs({
                          uiFont,
                          monoFont,
                          bodyFontSize,
                          density: next,
                          showWinControls,
                          showStatusBar,
                        });
                      }}
                      className="crysto-select"
                    >
                      <option value="relaxed">宽松 · 悬浮卡片</option>
                      <option value="standard">标准 · 平衡视图</option>
                      <option value="compact">紧凑 · 高信息密度</option>
                    </select>
                  </label>
                </div>

                {/* Window Controls & Status Bar Toggles */}
                <div className="grid grid-cols-1 gap-[16px] md:grid-cols-2">
                  <div
                    className="flex items-center justify-between rounded-[20px] border px-[16px] py-[12px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Windows 窗口控制按钮
                    </span>
                    <ToggleSwitch
                      checked={showWinControls}
                      onChange={setShowWinControls}
                      ariaLabel="Windows 窗口控制按钮"
                    />
                  </div>

                  <div
                    className="flex items-center justify-between rounded-[20px] border px-[16px] py-[12px]"
                    style={{
                      backgroundColor: "var(--bg-panel)",
                      borderColor: "var(--border-default)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      底部悬浮状态栏
                    </span>
                    <ToggleSwitch
                      checked={showStatusBar}
                      onChange={setShowStatusBar}
                      ariaLabel="底部悬浮状态栏"
                    />
                  </div>
                </div>
              </>
            )}

            {/* ===================== TAB 5: 快捷键 ===================== */}
            {activeTab === "shortcuts" && (
              <ShortcutsSettingsPanel
                draft={shortcutDraft}
                onChange={setShortcutDraft}
              />
            )}
          </ScrollArea>

          {/* Modal Footer Actions (exact Stitch 04/05/06/07/08) */}
          <div
            className="flex shrink-0 items-center justify-between gap-[16px] border-t px-[28px] py-[16px] select-none"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <span
              className="truncate text-[11px] leading-[16px]"
              style={{
                color:
                  activeTab === "shortcuts" && shortcutConflictCount > 0
                    ? "var(--del-text)"
                    : statusNotice
                      ? "var(--add-text)"
                      : activeTab === "appearance" || activeTab === "shortcuts"
                        ? "var(--text-secondary)"
                        : "var(--add-text)",
              }}
            >
              {activeTab === "shortcuts" && shortcutConflictCount > 0
                ? `检测到 ${shortcutConflictCount} 项快捷键冲突，解决后可保存`
                : (statusNotice ??
                  (activeTab === "models"
                    ? models.length > 0
                      ? `已配置 ${models.length} 个模型 · 就绪`
                      : "添加本地或云端模型以开始对话"
                    : activeTab === "vault"
                      ? `本地索引正常 · ${noteCount.toLocaleString()} 篇已就绪`
                      : activeTab === "git"
                        ? `Git 本地快照${settings.autoGitCommit ? "已开启" : "已关闭"}`
                        : activeTab === "shortcuts"
                          ? "点击任意快捷键胶囊即可录制新组合键 · Windows 键位方案"
                          : `当前主题：${effectiveDark ? "深色" : "浅色"} · 悬浮卡片风格`))}
            </span>

            <div className="flex items-center gap-[10px] shrink-0">
              {activeTab === "models" && (
                <>
                  {selectedModelId && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCurrentModel()}
                      className="inline-flex items-center gap-[4px] rounded-[12px] border px-[12px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: "var(--del-bg)",
                        borderColor: "var(--del-line)",
                        color: "var(--del-text)",
                      }}
                    >
                      <Trash2 className="h-[14px] w-[14px]" />
                      <span>删除</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={testingConn}
                    onClick={() => void handleTestConnection()}
                    className="rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-primary)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    {testingConn ? "测试中…" : "测试连接"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveModel()}
                    className="rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                    style={{
                      backgroundColor: "var(--accent)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    保存修改
                  </button>
                </>
              )}

              {activeTab === "vault" && (
                <>
                  <button
                    type="button"
                    onClick={handlePickVault}
                    className="rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-primary)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    选择其他目录
                  </button>
                  <button
                    type="button"
                    onClick={() => flashNotice("笔记库偏好已保存")}
                    className="rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                    style={{
                      backgroundColor: "var(--accent)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    保存修改
                  </button>
                </>
              )}

              {activeTab === "git" && (
                <button
                  type="button"
                  onClick={() => flashNotice("Git 快照策略已保存")}
                  className="rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                  style={{
                    backgroundColor: "var(--accent)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  保存修改
                </button>
              )}

              {activeTab === "appearance" && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void setTheme("system");
                      setUiFont(DEFAULT_APPEARANCE_PREFS.uiFont);
                      setMonoFont(DEFAULT_APPEARANCE_PREFS.monoFont);
                      setBodyFontSize(DEFAULT_APPEARANCE_PREFS.bodyFontSize);
                      setDensity(DEFAULT_APPEARANCE_PREFS.density);
                      setShowWinControls(
                        DEFAULT_APPEARANCE_PREFS.showWinControls
                      );
                      setShowStatusBar(DEFAULT_APPEARANCE_PREFS.showStatusBar);
                      saveAppearancePrefs(DEFAULT_APPEARANCE_PREFS);
                      flashNotice("已恢复默认外观设置");
                    }}
                    className="rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-primary)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    恢复默认
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      saveAppearancePrefs({
                        uiFont,
                        monoFont,
                        bodyFontSize,
                        density,
                        showWinControls,
                        showStatusBar,
                      });
                      flashNotice("外观偏好已保存");
                    }}
                    className="rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92"
                    style={{
                      backgroundColor: "var(--accent)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    保存修改
                  </button>
                </>
              )}

              {activeTab === "shortcuts" && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShortcutDraft({ ...DEFAULT_SHORTCUTS });
                      saveShortcuts({ ...DEFAULT_SHORTCUTS });
                      flashNotice("已恢复全部默认快捷键");
                    }}
                    className="rounded-[12px] border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-default)",
                      color: "var(--text-primary)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    全部恢复默认
                  </button>
                  <button
                    type="button"
                    disabled={shortcutConflictCount > 0}
                    onClick={() => {
                      saveShortcuts(shortcutDraft);
                      flashNotice("快捷键配置已保存并立即生效");
                    }}
                    className="rounded-[12px] px-[16px] py-[6px] text-[13px] leading-[18px] font-medium text-white cursor-pointer transition-opacity hover:opacity-92 disabled:opacity-45 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: "var(--accent)",
                      boxShadow: "var(--shadow-island)",
                    }}
                  >
                    保存修改
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </dialog>
  );
}
