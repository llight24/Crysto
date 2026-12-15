import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Brain,
  Check,
  ChevronRight,
  Settings,
  Sparkles,
  Star,
} from "lucide-react";
import type {
  ApiCompatibility,
  ModelConfig,
  ReasoningEffort,
} from "../../types/model";
import {
  makeModelKey,
  useSettingsStore,
} from "../../store/useSettingsStore";
import { ScrollArea } from "../ui/ScrollArea";

interface ModelEntry {
  key: string;
  configId: string;
  modelId: string;
  providerName: string;
  supportsVision: boolean;
}

interface ModelSelectorMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
}

const VIEWPORT_PAD = 8;
const OFFSET_GAP = 6;
const SUBMENU_WIDTH = 192;

const THINKING_LEVELS: Array<{
  id: ReasoningEffort;
  label: string;
  short: string;
  desc: string;
}> = [
  { id: "none", label: "关闭", short: "", desc: "不启用深度思考" },
  { id: "low", label: "低", short: "低", desc: "轻量推理 · 快速响应" },
  { id: "medium", label: "中", short: "中", desc: "均衡推理与速度" },
  { id: "high", label: "高", short: "高", desc: "深度推理 · 复杂整理" },
];

function resolveProviderName(
  model: ModelConfig,
  compatibility?: ApiCompatibility
): string {
  const url = model.baseUrl.toLowerCase();
  if (url.includes("openai.com")) return "OpenAI";
  if (url.includes("deepseek.com")) return "DeepSeek";
  if (url.includes("anthropic.com")) return "Anthropic";
  if (url.includes("generativelanguage.googleapis.com")) return "Google Gemini";
  if (url.includes("openrouter.ai")) return "OpenRouter";
  if (url.includes("opencode.ai")) return "OpenCode";
  if (url.includes("siliconflow")) return "SiliconFlow";
  if (url.includes("dashscope.aliyuncs.com")) return "通义千问";
  if (url.includes("bigmodel.cn")) return "智谱 BigModel";
  if (url.includes("moonshot.cn")) return "Moonshot";
  if (
    url.includes("127.0.0.1:11434") ||
    url.includes("localhost:11434") ||
    compatibility === "ollama"
  ) {
    return "Ollama 本地";
  }
  try {
    const host = new URL(model.baseUrl).hostname.replace(/^www\./, "");
    if (host) return host;
  } catch {
    // ignore
  }
  return model.name || "自定义供应商";
}

export function ModelSelectorMenu({
  open,
  onOpenChange,
  trigger,
}: ModelSelectorMenuProps) {
  const {
    models,
    modelAdvancedMap,
    favoriteModels,
    reasoningEffortMap,
    selectProviderModel,
    toggleFavoriteModel,
    setReasoningEffort,
    setSettingsDialogOpen,
    getActiveModel,
  } = useSettingsStore();

  const activeModel = getActiveModel();
  const activeKey = activeModel
    ? makeModelKey(activeModel.id, activeModel.modelId)
    : null;

  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const subMenuRef = useRef<HTMLDivElement>(null);
  const closeSubTimerRef = useRef<number | null>(null);
  const unmountMainTimerRef = useRef<number | null>(null);
  const unmountSubTimerRef = useRef<number | null>(null);

  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const [mainSide, setMainSide] = useState<"up" | "down">("up");
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null
  );
  const [hoveredEntry, setHoveredEntry] = useState<ModelEntry | null>(null);
  const [subVisible, setSubVisible] = useState(false);
  const [subSide, setSubSide] = useState<"right" | "left">("right");
  const [subCoords, setSubCoords] = useState<{ left: number; top: number } | null>(
    null
  );

  // Build flat entries and provider-grouped entries (respecting enabled switch & extraModelIds)
  const { allEntries, providerGroups } = useMemo(() => {
    const entries: ModelEntry[] = [];
    const groupMap = new Map<string, ModelEntry[]>();

    for (const cfg of models) {
      const adv = modelAdvancedMap[cfg.id];
      if (adv && adv.enabled === false) continue;

      const providerName = resolveProviderName(cfg, adv?.compatibility);
      const ids = Array.from(
        new Set([cfg.modelId, ...(adv?.extraModelIds ?? [])].filter(Boolean))
      );

      for (const mid of ids) {
        const entry: ModelEntry = {
          key: makeModelKey(cfg.id, mid),
          configId: cfg.id,
          modelId: mid,
          providerName,
          supportsVision: cfg.capabilities.vision,
        };
        entries.push(entry);
        const list = groupMap.get(providerName) ?? [];
        list.push(entry);
        groupMap.set(providerName, list);
      }
    }

    return {
      allEntries: entries,
      providerGroups: Array.from(groupMap.entries()).map(([provider, items]) => ({
        provider,
        items,
      })),
    };
  }, [models, modelAdvancedMap]);

  const favoriteEntries = useMemo(() => {
    const byKey = new Map(allEntries.map((e) => [e.key, e]));
    return favoriteModels
      .map((k) => byKey.get(k))
      .filter((e): e is ModelEntry => Boolean(e));
  }, [allEntries, favoriteModels]);

  const clearSubTimer = () => {
    if (closeSubTimerRef.current !== null) {
      window.clearTimeout(closeSubTimerRef.current);
      closeSubTimerRef.current = null;
    }
    if (unmountSubTimerRef.current !== null) {
      window.clearTimeout(unmountSubTimerRef.current);
      unmountSubTimerRef.current = null;
    }
  };

  const scheduleCloseSub = () => {
    clearSubTimer();
    closeSubTimerRef.current = window.setTimeout(() => {
      setSubVisible(false);
      unmountSubTimerRef.current = window.setTimeout(() => {
        setHoveredEntry(null);
        setSubCoords(null);
        unmountSubTimerRef.current = null;
      }, 150);
    }, 120);
  };

  const updateMainPosition = () => {
    const triggerEl = triggerWrapRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;

    const tr = triggerEl.getBoundingClientRect();
    const mr = menuEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Default left-aligned to trigger; translate cleanly if clipped horizontally
    let left = tr.left;
    if (left + mr.width > vw - VIEWPORT_PAD) {
      left = vw - mr.width - VIEWPORT_PAD;
    }
    if (left < VIEWPORT_PAD) {
      left = VIEWPORT_PAD;
    }

    // Drop-up above trigger; flip below if not enough room above
    let side: "up" | "down" = "up";
    let top = tr.top - mr.height - OFFSET_GAP;
    if (top < VIEWPORT_PAD) {
      top = Math.min(vh - mr.height - VIEWPORT_PAD, tr.bottom + OFFSET_GAP);
      side = "down";
    }

    setMainSide(side);
    setCoords({ left: Math.round(left), top: Math.round(top) });
  };

  useEffect(() => {
    if (unmountMainTimerRef.current !== null) {
      window.clearTimeout(unmountMainTimerRef.current);
      unmountMainTimerRef.current = null;
    }
    if (open) {
      setMounted(true);
    } else {
      setVisible(false);
      setSubVisible(false);
      clearSubTimer();
      unmountMainTimerRef.current = window.setTimeout(() => {
        setMounted(false);
        setCoords(null);
        setHoveredEntry(null);
        setSubCoords(null);
        unmountMainTimerRef.current = null;
      }, 160);
    }
    return () => {
      if (unmountMainTimerRef.current !== null) {
        window.clearTimeout(unmountMainTimerRef.current);
      }
      clearSubTimer();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!mounted || !open) return;
    updateMainPosition();
    const raf = window.requestAnimationFrame(() => {
      setVisible(true);
    });
    window.addEventListener("resize", updateMainPosition);
    window.addEventListener("scroll", updateMainPosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", updateMainPosition);
      window.removeEventListener("scroll", updateMainPosition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, open, allEntries.length, favoriteEntries.length]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerWrapRef.current?.contains(target) ||
        menuRef.current?.contains(target) ||
        subMenuRef.current?.contains(target)
      ) {
        return;
      }
      onOpenChange(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onOpenChange(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, onOpenChange]);

  const handleRowHover = (
    entry: ModelEntry,
    rowEl: HTMLDivElement | null
  ) => {
    clearSubTimer();
    setHoveredEntry(entry);
    if (!menuRef.current || !rowEl) return;

    const mr = menuRef.current.getBoundingClientRect();
    const rr = rowEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estimatedSubHeight = 178;

    // Pop out to the right of the main menu; flip left if clipped on the right
    let side: "right" | "left" = "right";
    let left = mr.right + 6;
    if (left + SUBMENU_WIDTH > vw - VIEWPORT_PAD) {
      left = Math.max(VIEWPORT_PAD, mr.left - SUBMENU_WIDTH - 6);
      side = "left";
    }

    let top = rr.top - 4;
    if (top + estimatedSubHeight > vh - VIEWPORT_PAD) {
      top = Math.max(VIEWPORT_PAD, vh - estimatedSubHeight - VIEWPORT_PAD);
    }

    setSubSide(side);
    setSubCoords({ left: Math.round(left), top: Math.round(top) });
    window.requestAnimationFrame(() => {
      setSubVisible(true);
    });
  };

  const renderModelRow = (entry: ModelEntry, keyPrefix: string) => {
    const isActive = entry.key === activeKey;
    const isHovered = hoveredEntry?.key === entry.key;
    const isFav = favoriteModels.includes(entry.key);
    const effort = reasoningEffortMap[entry.key] ?? "none";
    const effortInfo = THINKING_LEVELS.find((t) => t.id === effort);

    return (
      <div
        key={`${keyPrefix}-${entry.key}`}
        role="menuitem"
        onMouseEnter={(e) => handleRowHover(entry, e.currentTarget)}
        onMouseLeave={scheduleCloseSub}
        onClick={() => {
          selectProviderModel(entry.configId, entry.modelId);
          onOpenChange(false);
        }}
        className="group flex min-h-[34px] w-full items-center gap-[8px] rounded-[10px] px-[10px] py-[6px] text-left cursor-pointer transition-colors"
        style={{
          backgroundColor: isActive
            ? "var(--bg-surface)"
            : isHovered
              ? "var(--bg-hover)"
              : "transparent",
          boxShadow: isActive ? "var(--shadow-island)" : undefined,
        }}
      >
        <Sparkles
          className="h-[14px] w-[14px] shrink-0"
          style={{
            color: isActive ? "var(--accent)" : "var(--text-tertiary)",
          }}
        />

        <span
          className="flex-1 truncate text-[12.5px] leading-[18px] font-medium"
          style={{
            color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
          }}
          title={entry.modelId}
        >
          {entry.modelId}
        </span>

        {effort !== "none" && effortInfo?.short && (
          <span
            className="shrink-0 rounded-full px-[6px] py-[1px] text-[10px] font-medium"
            style={{
              backgroundColor: "var(--mod-bg)",
              color: "var(--accent-text)",
            }}
          >
            {effortInfo.short}
          </span>
        )}

        {/* Right Hover Favorite Star Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavoriteModel(entry.key);
          }}
          aria-label={isFav ? "取消收藏模型" : "收藏模型"}
          title={isFav ? "取消收藏" : "收藏此模型"}
          className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[6px] cursor-pointer transition-opacity hover:bg-[var(--bg-hover)]"
          style={{
            opacity: isFav || isHovered ? 1 : 0,
            pointerEvents: isFav || isHovered ? "auto" : "none",
            color: isFav ? "var(--mark-warn)" : "var(--text-tertiary)",
          }}
        >
          <Star
            className={`h-[12px] w-[12px] ${isFav ? "fill-current" : ""}`}
          />
        </button>

        {isActive ? (
          <Check
            className="h-[14px] w-[14px] shrink-0"
            style={{ color: "var(--accent)" }}
          />
        ) : (
          <ChevronRight
            className="h-[12px] w-[12px] shrink-0 transition-opacity"
            style={{
              opacity: isHovered ? 0.85 : 0.35,
              color: "var(--text-tertiary)",
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div ref={triggerWrapRef} className="relative inline-flex min-w-0 max-w-full">
      {trigger}

      {mounted &&
        createPortal(
          <>
            {/* Main Model Drop-up Menu (Unified Crysto v2.0 popover style) */}
            <div
              ref={menuRef}
              role="menu"
              aria-label="选择模型"
              data-side={mainSide}
              data-state={visible && coords ? "open" : "closed"}
              className="crysto-popover fixed z-50 flex w-[268px] flex-col rounded-[16px] border p-[6px] select-none"
              style={{
                left: coords ? `${coords.left}px` : "-9999px",
                top: coords ? `${coords.top}px` : "-9999px",
                visibility: coords ? "visible" : "hidden",
                backgroundColor: "var(--bg-panel)",
                borderColor: "var(--border-default)",
                boxShadow: "var(--shadow-popover)",
              }}
            >
              {/* Scrollable area with max-height when many models exist */}
              <ScrollArea
                className="max-h-[320px]"
                viewportClassName="flex flex-col gap-[2px] overflow-x-hidden"
              >
                {/* Top Favorites Section */}
                <div className="flex items-center gap-[5px] px-[10px] pt-[5px] pb-[4px]">
                  <Star
                    className="h-[11px] w-[11px] fill-current"
                    style={{ color: "var(--mark-warn)" }}
                  />
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    收藏模型
                  </span>
                </div>

                {favoriteEntries.length > 0 ? (
                  favoriteEntries.map((entry) => renderModelRow(entry, "fav"))
                ) : (
                  <div
                    className="px-[10px] py-[5px] text-[11px]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    悬停下方模型点击星标即可收藏
                  </div>
                )}

                {/* Provider Groups separated by Menu Dividers */}
                {providerGroups.map((group) => (
                  <div key={group.provider} className="flex flex-col gap-[2px]">
                    <div className="px-[4px] py-[4px]">
                      <div
                        className="h-[1px] w-full"
                        style={{ backgroundColor: "var(--border-subtle)" }}
                      />
                    </div>

                    <div className="px-[10px] pt-[3px] pb-[4px]">
                      <span
                        className="text-[11px] font-medium"
                        style={{ color: "var(--text-tertiary)" }}
                      >
                        {group.provider}
                      </span>
                    </div>

                    {group.items.map((entry) =>
                      renderModelRow(entry, `grp-${group.provider}`)
                    )}
                  </div>
                ))}
              </ScrollArea>

              {/* Fixed Footer */}
              <div className="px-[4px] py-[5px]">
                <div
                  className="h-[1px] w-full"
                  style={{ backgroundColor: "var(--border-subtle)" }}
                />
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenChange(false);
                  setSettingsDialogOpen(true);
                }}
                className="flex min-h-[34px] w-full items-center gap-[8px] rounded-[10px] px-[10px] py-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              >
                <Settings
                  className="h-[14px] w-[14px] shrink-0"
                  style={{ color: "var(--text-tertiary)" }}
                />
                <span
                  className="text-[12.5px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  管理模型…
                </span>
              </button>
            </div>

            {/* Right-side Cascading Thinking Level Submenu on Hover */}
            {hoveredEntry && subCoords && (
              <div
                ref={subMenuRef}
                role="menu"
                aria-label="思考等级"
                data-side={subSide}
                data-state={subVisible && visible ? "open" : "closed"}
                onMouseEnter={() => {
                  clearSubTimer();
                  setSubVisible(true);
                }}
                onMouseLeave={scheduleCloseSub}
                className="crysto-popover fixed z-50 flex flex-col gap-[2px] rounded-[16px] border p-[6px] select-none"
                style={{
                  width: `${SUBMENU_WIDTH}px`,
                  left: `${subCoords.left}px`,
                  top: `${subCoords.top}px`,
                  backgroundColor: "var(--bg-panel)",
                  borderColor: "var(--border-default)",
                  boxShadow: "var(--shadow-popover)",
                }}
              >
                <div className="flex items-center gap-[5px] px-[10px] pt-[5px] pb-[4px]">
                  <Brain
                    className="h-[11px] w-[11px]"
                    style={{ color: "var(--accent)" }}
                  />
                  <span
                    className="text-[11px] font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    思考等级
                  </span>
                </div>

                {THINKING_LEVELS.map((lvl) => {
                  const currentEffort =
                    reasoningEffortMap[hoveredEntry.key] ?? "none";
                  const isSelected = currentEffort === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setReasoningEffort(hoveredEntry.key, lvl.id);
                        selectProviderModel(
                          hoveredEntry.configId,
                          hoveredEntry.modelId
                        );
                        onOpenChange(false);
                      }}
                      className="flex min-h-[34px] w-full items-center gap-[8px] rounded-[10px] px-[10px] py-[6px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isSelected
                          ? "var(--bg-surface)"
                          : undefined,
                        boxShadow: isSelected
                          ? "var(--shadow-island)"
                          : undefined,
                      }}
                    >
                      <div className="flex flex-1 flex-col min-w-0">
                        <span
                          className="text-[12.5px] font-medium leading-[17px]"
                          style={{
                            color: isSelected
                              ? "var(--text-primary)"
                              : "var(--text-secondary)",
                          }}
                        >
                          {lvl.label}
                        </span>
                        <span
                          className="truncate text-[10.5px] mt-[1px]"
                          style={{ color: "var(--text-tertiary)" }}
                        >
                          {lvl.desc}
                        </span>
                      </div>
                      {isSelected && (
                        <Check
                          className="h-[13px] w-[13px] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>,
          document.body
        )}
    </div>
  );
}
