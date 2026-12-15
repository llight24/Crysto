import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Cloud,
  Folder,
  FolderOpen,
  FolderSearch,
  GitBranch,
  Info,
  Minus,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useVaultStore } from "../../store/useVaultStore";
import { tauriApi } from "../../services/tauriApi";
import type { ModelConfig, ThemePreference } from "../../types/model";
import type { FileNode } from "../../types/vault";
import { ModelForm } from "./ModelForm";
import { ScrollArea } from "../ui/ScrollArea";

type SettingsTab = "vault" | "models" | "git" | "appearance";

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
  const [editingModel, setEditingModel] = useState<ModelConfig | null>(null);
  const [creatingModel, setCreatingModel] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formMounted, setFormMounted] = useState(false);
  const [justSavedModelId, setJustSavedModelId] = useState<string | null>(null);
  const closeFormTimerRef = useRef<number | null>(null);
  const savedBadgeTimerRef = useRef<number | null>(null);

  const openModelForm = (target: ModelConfig | null) => {
    if (closeFormTimerRef.current !== null) {
      window.clearTimeout(closeFormTimerRef.current);
      closeFormTimerRef.current = null;
    }
    setEditingModel(target);
    setCreatingModel(target === null);
    setFormMounted(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setFormOpen(true);
      });
    });
  };

  const closeModelForm = () => {
    setFormOpen(false);
    if (closeFormTimerRef.current !== null) {
      window.clearTimeout(closeFormTimerRef.current);
    }
    closeFormTimerRef.current = window.setTimeout(() => {
      setFormMounted(false);
      setEditingModel(null);
      setCreatingModel(false);
      closeFormTimerRef.current = null;
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (closeFormTimerRef.current !== null) {
        window.clearTimeout(closeFormTimerRef.current);
      }
      if (savedBadgeTimerRef.current !== null) {
        window.clearTimeout(savedBadgeTimerRef.current);
      }
    };
  }, []);

  const noteCount = useMemo(() => countNotes(fileTree), [fileTree]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (settingsDialogOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [settingsDialogOpen]);

  // Light-dismiss fallback for runtimes without native <dialog closedby="any">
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

  const handleClose = () => {
    setSettingsDialogOpen(false);
    if (closeFormTimerRef.current !== null) {
      window.clearTimeout(closeFormTimerRef.current);
    }
    closeFormTimerRef.current = window.setTimeout(() => {
      setFormOpen(false);
      setFormMounted(false);
      setEditingModel(null);
      setCreatingModel(false);
      closeFormTimerRef.current = null;
    }, 220);
  };

  const handlePickVault = async () => {
    const picked = await tauriApi.pickVaultDirectory();
    if (picked) {
      await setVaultPath(picked);
      await refreshVault(picked);
    }
  };

  const navItems: Array<{
    id: SettingsTab;
    label: string;
    icon: typeof Folder;
  }> = [
    { id: "vault", label: "本地笔记库", icon: Folder },
    { id: "models", label: "模型与 API", icon: Sparkles },
    { id: "git", label: "Git 与快照", icon: GitBranch },
    { id: "appearance", label: "外观与主题", icon: Palette },
  ];

  const vaultFolderName = settings.vaultPath
    ? settings.vaultPath.split(/[\\/]/).filter(Boolean).pop() ||
      settings.vaultPath
    : "Vault";

  const renderSectionHead = (Icon: typeof Folder, label: string) => (
    <div className="flex items-center gap-[8px]">
      <Icon
        className="h-[18px] w-[18px] shrink-0"
        style={{ color: "var(--accent)" }}
      />
      <span
        className="text-[17px] font-semibold tracking-[0.4px] shrink-0"
        style={{ color: "var(--text-primary)" }}
      >
        {label}
      </span>
    </div>
  );

  const renderCustomCheckRow = (
    checked: boolean,
    title: string,
    desc: string,
    onToggle: () => void
  ) => (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-start gap-[8px] text-left cursor-pointer py-[2px]"
    >
      <span
        className="mt-[2px] flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[4px] border transition-colors"
        style={{
          backgroundColor: checked ? "var(--accent)" : "transparent",
          borderColor: checked ? "#5B9AF766" : "var(--border-strong)",
        }}
      >
        {checked && (
          <Check className="h-[9px] w-[9px] text-white" strokeWidth={3} />
        )}
      </span>
      <div className="flex flex-col gap-[2px]">
        <span
          className="text-[13px] font-medium leading-tight"
          style={{ color: "var(--text-primary)" }}
        >
          {title}
        </span>
        <span
          className="text-[11.5px] leading-[1.45]"
          style={{ color: "var(--text-tertiary)" }}
        >
          {desc}
        </span>
      </div>
    </button>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-dialog-title"
      onClose={handleClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      {/* Header (64px, bg-panel, exact Crysto 2.0 spec) */}
      <div
        className="flex h-[64px] shrink-0 items-center justify-between border-b px-[22px] select-none"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex items-center gap-[8px]">
          <div
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[6px] border"
            style={{
              backgroundColor: "var(--accent-soft)",
              borderColor: "var(--accent-line)",
              color: "var(--accent-text)",
            }}
          >
            <SlidersHorizontal className="h-[12px] w-[12px]" />
          </div>
          <div className="flex flex-col gap-[1px]">
            <h1
              id="settings-dialog-title"
              className="m-0 text-[16px] font-semibold leading-tight"
              style={{ color: "var(--text-primary)" }}
            >
              设置
            </h1>
            <span
              className="text-[11px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              本地优先 · 数据只存在你的磁盘
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="关闭设置窗口"
          className="flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <X className="h-[13px] w-[13px]" />
        </button>
      </div>

      {/* Body: 210px Left Nav (bg-rail) + Scrollable Right Content (bg-app, exact Crysto 2.0 spec) */}
      <div
        className="flex flex-1 min-h-0 overflow-hidden"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        {/* Left Navigation Rail (210px, bg-rail) */}
        <nav
          aria-label="设置分类"
          className="flex w-[210px] shrink-0 flex-col justify-between border-r px-[12px] py-[18px] select-none"
          style={{
            backgroundColor: "var(--rail)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex flex-col gap-[6px]">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-[40px] w-full items-center gap-[10px] rounded-[11px] px-[14px] text-left text-[13px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] ${
                    active ? "font-semibold" : "font-normal"
                  }`}
                  style={{
                    backgroundColor: active ? "var(--bg-surface)" : "transparent",
                    boxShadow: active ? "var(--shadow-card)" : undefined,
                    color: active
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  {active && (
                    <span
                      className="h-[12px] w-[2px] shrink-0 rounded-[1px]"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <Icon
                    className="h-[16px] w-[16px] shrink-0"
                    style={{
                      color: active
                        ? "var(--accent-text)"
                        : "var(--text-tertiary)",
                    }}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-[5px] px-[10px] py-[8px] text-[11px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Info className="h-[9px] w-[9px] shrink-0" />
            <span>Crysto 0.0.1 · 本地版</span>
          </div>
        </nav>

        {/* Right Content Area (overlay scrollbar: 0px width impact, 3s auto-hide) */}
        <ScrollArea
          className="flex-1"
          viewportClassName="flex flex-col gap-4 px-[20px] py-[16px]"
        >
          {/* Tab 1: Local Vault (exact Crysto.pen "设置 · 本地笔记库") */}
          {activeTab === "vault" && (
            <section key="tab-vault" className="crysto-view-enter flex flex-col gap-[10px]">
              {renderSectionHead(Folder, "本地笔记库")}

              <div className="flex items-center gap-[6px]">
                <div
                  className="flex h-[38px] flex-1 items-center gap-[7px] rounded-[6px] border px-[12px] min-w-0"
                  style={{
                    backgroundColor: "var(--bg-input)",
                    borderColor: "var(--border-default)",
                  }}
                >
                  <FolderOpen
                    className="h-[13px] w-[13px] shrink-0"
                    style={{ color: "var(--text-tertiary)" }}
                  />
                  <span
                    className="flex-1 truncate font-mono text-[13px]"
                    style={{
                      color: settings.vaultPath
                        ? "var(--text-primary)"
                        : "var(--text-tertiary)",
                    }}
                  >
                    {settings.vaultPath || "尚未选择本地笔记库文件夹"}
                  </span>
                  <span
                    className="shrink-0 font-mono text-[10.5px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    {settings.vaultPath
                      ? `${noteCount} 篇笔记`
                      : "未选择"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handlePickVault}
                  className="flex h-[32px] items-center gap-[4px] rounded-[6px] border px-[10px] text-[12px] font-medium cursor-pointer shrink-0"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-default)",
                    color: "var(--text-primary)",
                  }}
                >
                  <FolderSearch
                    className="h-[11px] w-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span>更换</span>
                </button>
              </div>

              <div className="pt-[6px]">
                {renderCustomCheckRow(
                  settings.autoGitCommit,
                  "Accept 写入时自动创建 Git 快照",
                  "每次接受 diff 前先提交一次快照，回档时不丢任何内容",
                  () => setAutoGitCommit(!settings.autoGitCommit)
                )}
              </div>
            </section>
          )}

          {/* Tab 2: Models & API (exact 1:1 replica of ui/Crysto.pen "设置 · 模型与 API") */}
          {activeTab === "models" && (
            <section key="tab-models" className="crysto-view-enter flex flex-col gap-[12px]">
              {renderSectionHead(Sparkles, "模型列表")}

              {models.length > 0 && (
                <div className="flex flex-col gap-[12px]">
                  {models.map((m) => {
                    const isDefault = settings.activeModelId === m.id;
                    const isEditing = formOpen && editingModel?.id === m.id;
                    const isJustSaved = justSavedModelId === m.id;
                    const adv = modelAdvancedMap[m.id];
                    const isEnabled = adv?.enabled ?? true;
                    const displayUrl = m.baseUrl.replace(/^https?:\/\//i, "");
                    const caps = [
                      { label: "文本", enabled: true },
                      { label: "视觉", enabled: m.capabilities.vision },
                      { label: "Tool", enabled: m.capabilities.tools },
                    ];

                    const toggleEnabled = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      setModelAdvanced(m.id, {
                        enabled: !isEnabled,
                        compatibility: adv?.compatibility ?? "openai",
                        extraModelIds: adv?.extraModelIds ?? [],
                        headers: adv?.headers ?? [],
                        temperature: adv?.temperature ?? 0.3,
                        topP: adv?.topP ?? 0.95,
                        maxContextTokens: adv?.maxContextTokens ?? 128000,
                        maxTokens: adv?.maxTokens ?? 8192,
                        streaming: adv?.streaming ?? true,
                        autoRetry: adv?.autoRetry ?? true,
                        requestLog: adv?.requestLog ?? false,
                        timeoutSeconds: adv?.timeoutSeconds ?? 60,
                      });
                    };

                    return (
                      <div
                        key={m.id}
                        onClick={() => setActiveModelId(m.id)}
                        className={`flex min-h-[58px] flex-col justify-center gap-[6px] rounded-[7px] border px-[12px] py-[10px] cursor-pointer transition-colors duration-200 ${
                          isJustSaved ? "crysto-model-card-saved" : ""
                        }`}
                        style={{
                          backgroundColor:
                            isEditing || isDefault
                              ? "var(--bg-surface)"
                              : "var(--bg-app)",
                          borderColor:
                            isEditing || isDefault
                              ? "var(--accent-line)"
                              : "var(--border-subtle)",
                        }}
                      >
                        {/* Card Row */}
                        <div className="flex items-center gap-[7px]">
                          <span
                            className="truncate text-[13px] font-semibold leading-tight"
                            style={{
                              color: isEnabled
                                ? "var(--text-primary)"
                                : "var(--text-tertiary)",
                            }}
                          >
                            {m.name}
                          </span>

                          {isDefault && (
                            <span
                              className="shrink-0 rounded-[4px] px-[5px] py-[1px] text-[8.5px] font-medium"
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent-text)",
                              }}
                            >
                              默认模型
                            </span>
                          )}

                          {isJustSaved && (
                            <span
                              className="crysto-badge-pop flex shrink-0 items-center gap-[3px] rounded-[4px] border px-[5px] py-[1px] text-[8.5px] font-medium"
                              style={{
                                backgroundColor: "var(--add-bg)",
                                borderColor: "var(--add-line)",
                                color: "var(--add)",
                              }}
                            >
                              <Check className="h-[8px] w-[8px]" strokeWidth={2.5} />
                              <span>已保存</span>
                            </span>
                          )}

                          <span className="flex-1" />

                          {/* Card Caps */}
                          <div className="flex items-center gap-[4px] shrink-0">
                            {caps.map((cap) => (
                              <span
                                key={cap.label}
                                className="flex items-center gap-[3px] rounded-[4px] border px-[5px] py-[1px] text-[8.5px]"
                                style={{
                                  backgroundColor: cap.enabled
                                    ? "var(--bg-elevated)"
                                    : "transparent",
                                  borderColor: cap.enabled
                                    ? "var(--border-default)"
                                    : "var(--border-subtle)",
                                  color: cap.enabled
                                    ? "var(--text-secondary)"
                                    : "var(--text-tertiary)",
                                }}
                              >
                                {cap.enabled ? (
                                  <Check className="h-[8px] w-[8px]" />
                                ) : (
                                  <Minus className="h-[8px] w-[8px]" />
                                )}
                                <span>{cap.label}</span>
                              </span>
                            ))}
                          </div>

                          {/* Enable Switch (22x13, 7x7 knob) */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isEnabled}
                            aria-label={`启用或停用 ${m.name}`}
                            onClick={toggleEnabled}
                            className="flex h-[13px] w-[22px] shrink-0 items-center rounded-full p-[2px] cursor-pointer transition-colors"
                            style={{
                              backgroundColor: isEnabled
                                ? "var(--accent)"
                                : "var(--bg-elevated)",
                              justifyContent: isEnabled
                                ? "flex-end"
                                : "flex-start",
                            }}
                          >
                            <span
                              className="h-[7px] w-[7px] rounded-full"
                              style={{
                                backgroundColor: isEnabled
                                  ? "#FFFFFF"
                                  : "var(--text-tertiary)",
                              }}
                            />
                          </button>

                          {/* Card Actions (18x18 pencil & trash-2) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openModelForm(m);
                            }}
                            aria-label={`编辑 ${m.name}`}
                            className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] cursor-pointer hover:opacity-80"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            <Pencil className="h-[10px] w-[10px]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (editingModel?.id === m.id) {
                                closeModelForm();
                              }
                              removeModel(m.id);
                            }}
                            aria-label={`删除 ${m.name}`}
                            className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] cursor-pointer hover:opacity-80"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            <Trash2 className="h-[10px] w-[10px]" />
                          </button>
                        </div>

                        {/* Card Url Row */}
                        <span
                          className="truncate font-mono text-[10.5px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {displayUrl}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Collapsible states wrapper (no phantom flex gaps when collapsed) */}
              <div className="flex flex-col">
                {/* Empty state when no models added and not currently adding */}
                <div
                  className="crysto-collapse"
                  data-open={models.length === 0 && !formOpen ? "true" : "false"}
                >
                  <div className="crysto-collapse-inner">
                    {models.length === 0 && (
                      <div
                        className="flex flex-col items-center justify-center gap-3 rounded-[8px] border border-dashed px-6 py-10 text-center"
                        style={{
                          backgroundColor: "var(--bg-app)",
                          borderColor: "var(--border-default)",
                        }}
                      >
                        <div
                          className="flex h-9 w-9 items-center justify-center rounded-[8px] border"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            borderColor: "var(--accent-line)",
                            color: "var(--accent-text)",
                          }}
                        >
                          <Sparkles className="h-4 w-4" />
                        </div>
                        <div className="flex flex-col gap-1">
                          <span
                            className="text-[12px] font-semibold"
                            style={{ color: "var(--text-primary)" }}
                          >
                            尚未添加任何 AI 模型
                          </span>
                          <span
                            className="max-w-[300px] text-[10.5px] leading-relaxed"
                            style={{ color: "var(--text-tertiary)" }}
                          >
                            添加 OpenAI、DeepSeek、Gemini 或本地 Ollama 兼容接口后，即可自动读取素材并整理到本地 Markdown 笔记库。
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openModelForm(null)}
                          className="mt-1 flex items-center gap-[4px] rounded-[5px] px-[12px] py-[6px] text-[11.5px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          <Plus className="h-[10px] w-[10px]" />
                          <span>添加模型</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom-right Add Model Row (exact q0RHtE artboard) when list has items & form closed */}
                <div
                  className="crysto-collapse"
                  data-open={models.length > 0 && !formOpen ? "true" : "false"}
                >
                  <div className="crysto-collapse-inner">
                    {models.length > 0 && (
                      <div className="flex items-center justify-end pt-[10px]">
                        <button
                          type="button"
                          onClick={() => openModelForm(null)}
                          className="flex items-center gap-[4px] rounded-[5px] px-[12px] py-[6px] text-[11.5px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
                          style={{ backgroundColor: "var(--accent)" }}
                        >
                          <Plus className="h-[10px] w-[10px]" />
                          <span>添加模型</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Edit / Add Panel (exact q6vvIc artboard) with smooth expand/collapse */}
                <div
                  className="crysto-collapse"
                  data-open={formOpen ? "true" : "false"}
                >
                  <div className="crysto-collapse-inner">
                    {formMounted && (creatingModel || editingModel) && (
                      <ModelForm
                        initial={editingModel}
                        onSaveAndActivate={async (m, adv) => {
                          await saveModel(m);
                          setModelAdvanced(m.id, adv);
                          await setActiveModelId(m.id);
                          setJustSavedModelId(m.id);
                          if (savedBadgeTimerRef.current !== null) {
                            window.clearTimeout(savedBadgeTimerRef.current);
                          }
                          savedBadgeTimerRef.current = window.setTimeout(() => {
                            setJustSavedModelId(null);
                            savedBadgeTimerRef.current = null;
                          }, 1600);
                          closeModelForm();
                        }}
                        onCancelEdit={closeModelForm}
                      />
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Tab 3: Git & Snapshots (exact Crysto.pen "设置 · Git 与快照") */}
          {activeTab === "git" && (
            <section key="tab-git" className="crysto-view-enter flex flex-col gap-[16px]">
              <div className="flex flex-col gap-[10px]">
                {renderSectionHead(GitBranch, "Git 快照")}

                {/* Repo Row (56px, bg-input, border-subtle, r=6) */}
                <div
                  className="flex h-[56px] items-center justify-between gap-[9px] rounded-[6px] border px-[12px]"
                  style={{
                    backgroundColor: "var(--bg-input)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <div className="flex items-center gap-[9px] min-w-0">
                    <GitBranch
                      className="h-[12px] w-[12px] shrink-0"
                      style={{
                        color: gitStatus?.isRepo
                          ? "var(--add)"
                          : "var(--text-tertiary)",
                      }}
                    />
                    <div className="flex flex-col gap-[2px] min-w-0">
                      <span
                        className="truncate font-mono text-[12px]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {settings.vaultPath
                          ? `${vaultFolderName}/.git`
                          : "尚未选择笔记库"}
                      </span>
                      <span
                        className="truncate font-mono text-[10.5px]"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {gitStatus?.isRepo
                          ? `${gitStatus.branch || "main"} · ${gitCommits.length} 次提交 · 未提交 ${gitStatus.dirtyCount} 项`
                          : "初始化后将自动生成 .gitignore 与初始快照"}
                      </span>
                    </div>
                  </div>

                  {gitStatus?.isRepo ? (
                    <span
                      className="flex items-center gap-[4px] rounded-full border px-[6px] py-[1px] font-mono text-[8.5px] shrink-0"
                      style={{
                        backgroundColor: "var(--add-bg)",
                        borderColor: "var(--add-line)",
                        color: "var(--add)",
                      }}
                    >
                      <span
                        className="h-[4px] w-[4px] rounded-full"
                        style={{ backgroundColor: "var(--add)" }}
                      />
                      <span>已连接</span>
                    </span>
                  ) : (
                    settings.vaultPath &&
                    gitStatus?.gitAvailable && (
                      <button
                        type="button"
                        onClick={initGitRepo}
                        className="rounded-[5px] px-[10px] py-[5px] text-[11px] font-semibold text-white cursor-pointer shrink-0"
                        style={{ backgroundColor: "var(--accent)" }}
                      >
                        一键初始化
                      </button>
                    )
                  )}
                </div>

                {/* Checkboxes */}
                {renderCustomCheckRow(
                  settings.autoGitCommit,
                  "Accept 写入时自动创建 Git 快照",
                  "每次接受 diff 前先提交一次快照，回档时不丢任何内容",
                  () => setAutoGitCommit(!settings.autoGitCommit)
                )}

                {renderCustomCheckRow(
                  gitAdvanced.snapshotBeforeSend,
                  "发送消息前先存档",
                  "在 AI 开始整理之前记录当前状态，便于对比",
                  () =>
                    updateGitAdvanced({
                      snapshotBeforeSend: !gitAdvanced.snapshotBeforeSend,
                    })
                )}

                {/* Commit Message Template */}
                <label className="flex flex-col gap-[6px]">
                  <span
                    className="text-[10.5px] font-medium tracking-[0.3px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    提交信息模板
                  </span>
                  <input
                    type="text"
                    value={gitAdvanced.commitTemplate}
                    onChange={(e) =>
                      updateGitAdvanced({ commitTemplate: e.target.value })
                    }
                    className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[12px] outline-none"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                </label>

                {/* Two-column Git Fields Row */}
                <div className="grid grid-cols-2 gap-[8px]">
                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[10.5px] font-medium tracking-[0.3px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      快照保留
                    </span>
                    <input
                      type="text"
                      value={gitAdvanced.retentionDays}
                      onChange={(e) =>
                        updateGitAdvanced({ retentionDays: e.target.value })
                      }
                      className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[12px] outline-none"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>

                  <label className="flex flex-col gap-[6px]">
                    <span
                      className="text-[10.5px] font-medium tracking-[0.3px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      回档分支前缀
                    </span>
                    <input
                      type="text"
                      value={gitAdvanced.rollbackBranchPrefix}
                      onChange={(e) =>
                        updateGitAdvanced({
                          rollbackBranchPrefix: e.target.value,
                        })
                      }
                      className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[12px] outline-none"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Divider */}
              <div
                className="h-[1px] w-full"
                style={{ backgroundColor: "var(--border-subtle)" }}
              />

              {/* Remote Backup Section */}
              <div className="flex flex-col gap-[10px]">
                {renderSectionHead(Cloud, "远程备份")}

                <div className="flex items-end gap-[8px]">
                  <label className="flex flex-1 flex-col gap-[6px]">
                    <span
                      className="text-[10.5px] font-medium tracking-[0.3px]"
                      style={{ color: "var(--text-tertiary)" }}
                    >
                      远程地址
                    </span>
                    <input
                      type="text"
                      placeholder="git@github.com:user/knowledge.git"
                      value={gitAdvanced.remoteUrl}
                      onChange={(e) =>
                        updateGitAdvanced({ remoteUrl: e.target.value })
                      }
                      className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[12px] outline-none"
                      style={{
                        backgroundColor: "var(--bg-app)",
                        borderColor: "var(--border-subtle)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </label>

                  {/* Auto Push Switch Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={gitAdvanced.autoPush}
                    onClick={() =>
                      updateGitAdvanced({ autoPush: !gitAdvanced.autoPush })
                    }
                    className="flex h-[28px] items-center gap-[6px] pb-[4px] shrink-0 cursor-pointer"
                  >
                    <span
                      className="relative flex h-[16px] w-[28px] items-center rounded-full border p-[2px] transition-colors"
                      style={{
                        backgroundColor: gitAdvanced.autoPush
                          ? "var(--accent)"
                          : "var(--bg-surface)",
                        borderColor: gitAdvanced.autoPush
                          ? "var(--accent-line)"
                          : "var(--border-strong)",
                      }}
                    >
                      <span
                        className="h-[10px] w-[10px] rounded-full bg-white transition-transform"
                        style={{
                          transform: gitAdvanced.autoPush
                            ? "translateX(12px)"
                            : "translateX(0px)",
                        }}
                      />
                    </span>
                    <span
                      className="text-[12px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      自动推送
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Tab 4: Appearance (exact Crysto.pen "设置 · 外观与主题") */}
          {activeTab === "appearance" && (
            <section key="tab-appearance" className="crysto-view-enter flex flex-col gap-[10px]">
              {renderSectionHead(Palette, "外观")}

              <div className="grid grid-cols-3 gap-[8px]">
                {(
                  [
                    { value: "system", label: "跟随系统", icon: Monitor },
                    { value: "light", label: "浅色", icon: Sun },
                    { value: "dark", label: "深色", icon: Moon },
                  ] as Array<{
                    value: ThemePreference;
                    label: string;
                    icon: typeof Monitor;
                  }>
                ).map((opt) => {
                  const active = settings.theme === opt.value;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTheme(opt.value)}
                      className={`flex h-[50px] items-center justify-center gap-[6px] rounded-[6px] border text-[12px] cursor-pointer transition-colors ${
                        active ? "font-semibold" : "font-normal"
                      }`}
                      style={{
                        backgroundColor: active
                          ? "var(--accent-soft)"
                          : "var(--bg-app)",
                        borderColor: active
                          ? "var(--accent-line)"
                          : "var(--border-subtle)",
                        color: active
                          ? "var(--accent-text)"
                          : "var(--text-tertiary)",
                      }}
                    >
                      <Icon className="h-[12px] w-[12px]" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </ScrollArea>
      </div>
    </dialog>
  );
}
