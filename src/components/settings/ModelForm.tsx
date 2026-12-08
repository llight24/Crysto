import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  PlugZap,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import type {
  ApiCompatibility,
  CustomHeaderEntry,
  ModelAdvancedParams,
  ModelConfig,
} from "../../types/model";
import {
  fetchAvailableModels,
  testModelConnection,
} from "../../services/llmClient";
import { useSettingsStore } from "../../store/useSettingsStore";
import { DropdownMenu, type DropdownMenuItem } from "../ui/DropdownMenu";
import { NumberField, NumberStepper } from "../ui/NumberInput";

const COMPAT_ITEMS: Array<
  DropdownMenuItem & { id: ApiCompatibility; shortLabel: string; dotColor: string }
> = [
  {
    id: "openai",
    label: "OpenAI 兼容",
    shortLabel: "OpenAI 兼容",
    desc: "/v1/chat/completions 标准协议",
    dotColor: "var(--accent)",
  },
  {
    id: "anthropic",
    label: "Anthropic 兼容",
    shortLabel: "Anthropic 兼容",
    desc: "Claude 代理 / 兼容层端点",
    dotColor: "var(--warn)",
  },
  {
    id: "ollama",
    label: "Ollama 本地",
    shortLabel: "Ollama 本地",
    desc: "127.0.0.1:11434/v1 免 Key",
    dotColor: "var(--add)",
  },
  {
    id: "gemini",
    label: "Gemini 兼容",
    shortLabel: "Gemini 兼容",
    desc: "Google OpenAI 兼容端点",
    dotColor: "var(--accent-strong)",
  },
];

interface ModelFormProps {
  initial?: ModelConfig | null;
  onSaveAndActivate: (
    model: ModelConfig,
    advanced: ModelAdvancedParams
  ) => Promise<void>;
  onCancelEdit?: () => void;
}

const DEFAULT_ADV: ModelAdvancedParams = {
  enabled: true,
  compatibility: "openai",
  extraModelIds: [],
  headers: [
    { id: "h-title", key: "X-Title", value: "Crysto" },
    { id: "h-ref", key: "HTTP-Referer", value: "crysto.app" },
  ],
  temperature: 0.3,
  topP: 0.95,
  maxContextTokens: 128000,
  maxTokens: 8192,
  streaming: true,
  autoRetry: true,
  requestLog: false,
  timeoutSeconds: 60,
};

export function ModelForm({
  initial,
  onSaveAndActivate,
  onCancelEdit,
}: ModelFormProps) {
  const modelAdvancedMap = useSettingsStore((s) => s.modelAdvancedMap);

  const [baseUrl, setBaseUrl] = useState(
    initial?.baseUrl ?? "https://api.openai.com/v1"
  );
  const [compatibility, setCompatibility] =
    useState<ApiCompatibility>("openai");
  const [compatMenuOpen, setCompatMenuOpen] = useState(false);
  const [apiKey, setApiKey] = useState(initial?.apiKey ?? "");
  const [modelIds, setModelIds] = useState<string[]>(
    initial?.modelId ? [initial.modelId] : []
  );
  const [defaultModelId, setDefaultModelId] = useState(initial?.modelId ?? "");
  const [addingChip, setAddingChip] = useState(false);
  const [chipDraft, setChipDraft] = useState("");
  const [pullingModels, setPullingModels] = useState(false);

  const [supportsVision, setSupportsVision] = useState(
    initial?.capabilities.vision ?? true
  );
  const [supportsTools, setSupportsTools] = useState(
    initial?.capabilities.tools ?? true
  );

  // Advanced Settings (exact Crysto.pen "Advanced Box")
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const [headers, setHeaders] = useState<CustomHeaderEntry[]>(
    DEFAULT_ADV.headers
  );
  const [temperature, setTemperature] = useState(DEFAULT_ADV.temperature);
  const [topP, setTopP] = useState(DEFAULT_ADV.topP);
  const [maxContextTokens, setMaxContextTokens] = useState(
    DEFAULT_ADV.maxContextTokens
  );
  const [maxTokens, setMaxTokens] = useState(DEFAULT_ADV.maxTokens);
  const [streaming, setStreaming] = useState(DEFAULT_ADV.streaming);
  const [autoRetry, setAutoRetry] = useState(DEFAULT_ADV.autoRetry);
  const [requestLog, setRequestLog] = useState(DEFAULT_ADV.requestLog);
  const [timeoutSeconds, setTimeoutSeconds] = useState(
    DEFAULT_ADV.timeoutSeconds
  );

  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<
    | { state: "idle"; text: string }
    | { state: "ok"; text: string; detail?: string }
    | { state: "err"; text: string; detail?: string }
  >({ state: "idle", text: "未验证" });
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (initial) {
      const adv = { ...DEFAULT_ADV, ...(modelAdvancedMap[initial.id] ?? {}) };
      const allIds = Array.from(
        new Set([initial.modelId, ...(adv.extraModelIds ?? [])].filter(Boolean))
      );
      setBaseUrl(initial.baseUrl);
      setCompatibility(adv.compatibility);
      setApiKey(initial.apiKey);
      setModelIds(allIds);
      setDefaultModelId(initial.modelId);
      setSupportsVision(initial.capabilities.vision);
      setSupportsTools(initial.capabilities.tools);
      setHeaders(adv.headers);
      setTemperature(adv.temperature);
      setTopP(adv.topP);
      setMaxContextTokens(adv.maxContextTokens);
      setMaxTokens(adv.maxTokens);
      setStreaming(adv.streaming);
      setAutoRetry(adv.autoRetry);
      setRequestLog(adv.requestLog);
      setTimeoutSeconds(adv.timeoutSeconds);
      setTestStatus({ state: "idle", text: "未验证" });
    } else {
      setBaseUrl("https://api.openai.com/v1");
      setCompatibility("openai");
      setApiKey("");
      setModelIds([]);
      setDefaultModelId("");
      setSupportsVision(true);
      setSupportsTools(true);
      setHeaders(DEFAULT_ADV.headers);
      setTemperature(DEFAULT_ADV.temperature);
      setTopP(DEFAULT_ADV.topP);
      setMaxContextTokens(DEFAULT_ADV.maxContextTokens);
      setMaxTokens(DEFAULT_ADV.maxTokens);
      setStreaming(DEFAULT_ADV.streaming);
      setAutoRetry(DEFAULT_ADV.autoRetry);
      setRequestLog(DEFAULT_ADV.requestLog);
      setTimeoutSeconds(DEFAULT_ADV.timeoutSeconds);
      setTestStatus({ state: "idle", text: "未验证" });
    }
  }, [initial, modelAdvancedMap]);

  const activePrimaryId = defaultModelId || modelIds[0] || chipDraft.trim();

  const buildModel = (): ModelConfig => {
    const cleanId = activePrimaryId || "gpt-4o";
    return {
      id: initial?.id ?? crypto.randomUUID(),
      name: initial?.name && initial.modelId === cleanId ? initial.name : cleanId,
      baseUrl: baseUrl.trim(),
      apiKey: apiKey.trim(),
      modelId: cleanId,
      capabilities: {
        text: true,
        vision: supportsVision,
        tools: supportsTools,
      },
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    };
  };

  const commitChipDraft = () => {
    const val = chipDraft.trim();
    if (val) {
      setModelIds((prev) => (prev.includes(val) ? prev : [...prev, val]));
      if (!defaultModelId) setDefaultModelId(val);
    }
    setChipDraft("");
    setAddingChip(false);
  };

  const removeModelChip = (idToRemove: string) => {
    setModelIds((prev) => {
      const next = prev.filter((id) => id !== idToRemove);
      if (defaultModelId === idToRemove) {
        setDefaultModelId(next[0] ?? "");
      }
      return next;
    });
  };

  const handlePullModels = async () => {
    if (!baseUrl.trim()) return;
    setPullingModels(true);
    setTestStatus({ state: "idle", text: "正在拉取模型列表…" });
    try {
      const fetched = await fetchAvailableModels(baseUrl, apiKey, headers);
      if (fetched.length > 0) {
        const picked = fetched.slice(0, 6);
        setModelIds((prev) => Array.from(new Set([...prev, ...picked])));
        if (!defaultModelId) setDefaultModelId(picked[0]);
        setTestStatus({
          state: "ok",
          text: `已拉取 ${fetched.length} 个模型`,
        });
      } else {
        setTestStatus({ state: "err", text: "未返回模型列表" });
      }
    } catch (err) {
      setTestStatus({
        state: "err",
        text: `拉取失败: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setPullingModels(false);
    }
  };

  const handleTest = async () => {
    if (!baseUrl.trim() || !activePrimaryId) return;
    setTesting(true);
    setTestStatus({ state: "idle", text: "验证中…" });
    try {
      const reply = await testModelConnection(buildModel(), headers, timeoutSeconds);
      setTestStatus({
        state: "ok",
        text: "连接正常",
        detail: `模型回复: ${reply}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestStatus({
        state: "err",
        text: msg.length > 32 ? `${msg.slice(0, 31)}…` : msg,
        detail: msg,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalIds = chipDraft.trim()
      ? Array.from(new Set([...modelIds, chipDraft.trim()]))
      : modelIds;
    const primary = defaultModelId || finalIds[0];
    if (!baseUrl.trim() || !primary) return;

    setSaving(true);
    try {
      const model: ModelConfig = {
        ...buildModel(),
        modelId: primary,
        name: initial?.name && initial.modelId === primary ? initial.name : primary,
      };
      const existingAdv = initial ? modelAdvancedMap[initial.id] : undefined;
      setSavedSuccess(true);
      await new Promise((r) => window.setTimeout(r, 180));
      await onSaveAndActivate(model, {
        enabled: existingAdv?.enabled ?? true,
        compatibility,
        extraModelIds: finalIds.filter((id) => id !== primary),
        headers: headers.filter((h) => h.key.trim() || h.value.trim()),
        temperature,
        topP,
        maxContextTokens,
        maxTokens,
        streaming,
        autoRetry,
        requestLog,
        timeoutSeconds,
      });
      setChipDraft("");
      setAddingChip(false);
    } finally {
      setSaving(false);
      setSavedSuccess(false);
    }
  };

  const renderCheckbox = (
    label: string,
    checked: boolean,
    onToggle?: () => void,
    disabled = false
  ) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className="flex items-center gap-[5px] text-[11px] cursor-pointer disabled:cursor-default"
    >
      <span
        className="flex h-[13px] w-[13px] items-center justify-center rounded-[3px] border transition-colors"
        style={{
          backgroundColor: checked ? "var(--accent)" : "transparent",
          borderColor: checked ? "#5B9AF766" : "var(--border-strong)",
        }}
      >
        {checked && (
          <Check className="h-[8px] w-[8px] text-white" strokeWidth={3} />
        )}
      </span>
      <span
        style={{
          color: checked ? "var(--text-primary)" : "var(--text-tertiary)",
        }}
      >
        {label}
      </span>
    </button>
  );

  const renderMiniSwitch = (
    label: string,
    checked: boolean,
    onToggle: () => void
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex items-center gap-[5px] cursor-pointer"
    >
      <span
        className="flex h-[13px] w-[22px] items-center rounded-full p-[2px] transition-colors"
        style={{
          backgroundColor: checked ? "var(--accent)" : "var(--bg-elevated)",
          justifyContent: checked ? "flex-end" : "flex-start",
        }}
      >
        <span
          className="h-[7px] w-[7px] rounded-full"
          style={{
            backgroundColor: checked ? "#FFFFFF" : "var(--text-tertiary)",
          }}
        />
      </span>
      <span
        className="text-[11px]"
        style={{ color: "var(--text-secondary)" }}
      >
        {label}
      </span>
    </button>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-[12px] rounded-[8px] border px-[14px] py-[13px]"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-default)",
      }}
    >
      {/* Edit Head */}
      <div className="flex items-center justify-between">
        <span
          className="text-[12.5px] font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          {initial ? "编辑模型" : "添加模型"}
        </span>
        {onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="rounded-[5px] border px-[7px] py-[3px] text-[11px] cursor-pointer"
            style={{
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            {initial ? "取消编辑" : "取消"}
          </button>
        )}
      </div>

      {/* Url Row: Base URL + 兼容性 (150px) */}
      <div className="flex items-end gap-[8px]">
        <label className="flex flex-1 flex-col gap-[6px] min-w-0">
          <span
            className="text-[10.5px] font-medium tracking-[0.3px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            Base URL
          </span>
          <input
            type="url"
            required
            placeholder="https://api.openai.com/v1"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setTestStatus({ state: "idle", text: "未验证" });
            }}
            className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[12.5px] outline-none"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
            }}
          />
        </label>

        <div className="flex w-[150px] shrink-0 flex-col gap-[6px]">
          <span
            className="text-[10.5px] font-medium tracking-[0.3px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            兼容性
          </span>
          {(() => {
            const activeCompat =
              COMPAT_ITEMS.find((c) => c.id === compatibility) ?? COMPAT_ITEMS[0];
            return (
              <DropdownMenu
                open={compatMenuOpen}
                onOpenChange={setCompatMenuOpen}
                headerLabel="接口兼容性"
                items={COMPAT_ITEMS}
                activeId={compatibility}
                onSelect={(id) => setCompatibility(id as ApiCompatibility)}
                direction="down"
                align="right"
                widthClass="w-[216px]"
                trigger={
                  <button
                    type="button"
                    onClick={() => setCompatMenuOpen((v) => !v)}
                    className="flex h-[36px] w-full items-center justify-between rounded-[6px] border px-[9px] cursor-pointer transition-colors"
                    style={{
                      backgroundColor: "var(--bg-app)",
                      borderColor: compatMenuOpen
                        ? "var(--accent-line)"
                        : "var(--border-default)",
                    }}
                  >
                    <span className="flex items-center gap-[5px] min-w-0">
                      <span
                        className="h-[5px] w-[5px] rounded-full shrink-0"
                        style={{ backgroundColor: activeCompat.dotColor }}
                      />
                      <span
                        className="truncate font-mono text-[12.5px]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {activeCompat.shortLabel}
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-[10px] w-[10px] shrink-0 transition-transform ${
                        compatMenuOpen ? "rotate-180" : ""
                      }`}
                      style={{ color: "var(--text-tertiary)" }}
                    />
                  </button>
                }
              />
            );
          })()}
        </div>
      </div>

      {/* Key Row */}
      <label className="flex flex-col gap-[6px]">
        <span
          className="text-[10.5px] font-medium tracking-[0.3px]"
          style={{ color: "var(--text-tertiary)" }}
        >
          API Key
        </span>
        <input
          type="password"
          placeholder="sk-••••••••••••••••••••••••••••"
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value);
            setTestStatus({ state: "idle", text: "未验证" });
          }}
          className="h-[36px] w-full rounded-[6px] border px-[11px] font-mono text-[13px] outline-none"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border-default)",
            color: "var(--text-primary)",
          }}
        />
      </label>

      {/* Field: 模型 ID (multi-chip box + 拉取模型) */}
      <div className="flex flex-col gap-[6px]">
        <div className="flex items-center justify-between">
          <span
            className="text-[10.5px] font-medium tracking-[0.3px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            模型 ID
          </span>
          <button
            type="button"
            disabled={pullingModels || !baseUrl.trim()}
            onClick={handlePullModels}
            className="flex items-center gap-[3px] py-[1px] text-[10.5px] font-medium cursor-pointer disabled:opacity-45"
            style={{ color: "var(--accent-text)" }}
          >
            <RefreshCw
              className={`h-[9px] w-[9px] ${pullingModels ? "animate-spin" : ""}`}
            />
            <span>拉取模型</span>
          </button>
        </div>

        <div
          className="flex flex-wrap items-center gap-x-[4px] gap-y-[8px] rounded-[6px] border px-[11px] py-[10px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border-default)",
          }}
        >
          {modelIds.map((id) => {
            const isDef = id === activePrimaryId;
            return (
              <div
                key={id}
                onClick={() => setDefaultModelId(id)}
                className="flex items-center gap-[5px] rounded-[4px] border px-[6px] py-[3px] cursor-pointer"
                style={{
                  backgroundColor: isDef
                    ? "var(--accent-soft)"
                    : "var(--bg-elevated)",
                  borderColor: isDef
                    ? "var(--accent-line)"
                    : "var(--border-subtle)",
                }}
              >
                <span
                  className="font-mono text-[11.5px]"
                  style={{
                    color: isDef
                      ? "var(--accent-text)"
                      : "var(--text-secondary)",
                  }}
                >
                  {id}
                </span>
                {isDef && (
                  <span
                    className="rounded-[3px] px-[4px] font-mono text-[7.5px]"
                    style={{
                      backgroundColor: "#3077EC33",
                      color: "var(--accent-text)",
                    }}
                  >
                    默认
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeModelChip(id);
                  }}
                  aria-label={`移除 ${id}`}
                  className="cursor-pointer"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  <X className="h-[9px] w-[9px]" />
                </button>
              </div>
            );
          })}

          {addingChip ? (
            <input
              type="text"
              autoFocus
              value={chipDraft}
              onChange={(e) => setChipDraft(e.target.value)}
              onBlur={commitChipDraft}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitChipDraft();
                } else if (e.key === "Escape") {
                  setChipDraft("");
                  setAddingChip(false);
                }
              }}
              placeholder="输入 Model ID 回车"
              className="h-[24px] w-[148px] rounded-[4px] border px-[6px] font-mono text-[11.5px] outline-none"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: "var(--accent-line)",
                color: "var(--text-primary)",
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingChip(true)}
              className="flex items-center gap-[4px] rounded-[4px] border px-[6px] py-[3px] text-[11px] cursor-pointer"
              style={{
                borderColor: "var(--border-default)",
                color: "var(--text-secondary)",
              }}
            >
              <Plus
                className="h-[9px] w-[9px]"
                style={{ color: "var(--text-tertiary)" }}
              />
              <span>添加模型 ID</span>
            </button>
          )}
        </div>

        <span
          className="text-[10.5px] leading-[1.4]"
          style={{ color: "var(--text-tertiary)" }}
        >
          同一服务可添加多个模型，会一起出现在顶部切换器
        </span>
      </div>

      {/* Caps Row + Advanced Settings Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-[12px]">
          {renderCheckbox("文本 / Markdown", true, undefined, true)}
          {renderCheckbox("多模态 / 视觉", supportsVision, () =>
            setSupportsVision((v) => !v)
          )}
          {renderCheckbox("Tool Calling", supportsTools, () =>
            setSupportsTools((v) => !v)
          )}
        </div>

        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex items-center gap-[4px] text-[11px] cursor-pointer shrink-0"
          style={{ color: "var(--text-tertiary)" }}
        >
          <span>高级设置</span>
          {advancedOpen ? (
            <ChevronUp className="h-[9px] w-[9px]" />
          ) : (
            <ChevronDown className="h-[9px] w-[9px]" />
          )}
        </button>
      </div>

      {/* Advanced Box (exact 1:1 replica of Crysto.pen "Advanced Box") */}
      <div
        className="crysto-collapse"
        data-open={advancedOpen ? "true" : "false"}
      >
        <div className="crysto-collapse-inner">
        <div
          className="flex flex-col gap-[11px] rounded-[7px] border p-[12px]"
          style={{
            backgroundColor: "var(--bg-app)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {/* Headers */}
          <div className="flex flex-col gap-[6px]">
            <span
              className="text-[10.5px] font-medium tracking-[0.3px]"
              style={{ color: "var(--text-tertiary)" }}
            >
              请求头
            </span>
            <div className="flex flex-col gap-[4px]">
              {headers.map((h) => (
                <div key={h.id} className="flex items-center gap-[5px]">
                  <input
                    type="text"
                    value={h.key}
                    onChange={(e) =>
                      setHeaders((prev) =>
                        prev.map((item) =>
                          item.id === h.id
                            ? { ...item, key: e.target.value }
                            : item
                        )
                      )
                    }
                    placeholder="Header Name"
                    className="h-[36px] w-[116px] shrink-0 rounded-[6px] border px-[11px] font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: "var(--bg-input)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                  <input
                    type="text"
                    value={h.value}
                    onChange={(e) =>
                      setHeaders((prev) =>
                        prev.map((item) =>
                          item.id === h.id
                            ? { ...item, value: e.target.value }
                            : item
                        )
                      )
                    }
                    placeholder="Value"
                    className="h-[36px] flex-1 min-w-0 rounded-[6px] border px-[11px] font-mono text-[13px] outline-none"
                    style={{
                      backgroundColor: "var(--bg-input)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--text-primary)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setHeaders((prev) => prev.filter((item) => item.id !== h.id))
                    }
                    aria-label="移除请求头"
                    className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[4px] cursor-pointer"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    <X className="h-[9px] w-[9px]" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setHeaders((prev) => [
                  ...prev,
                  { id: crypto.randomUUID(), key: "", value: "" },
                ])
              }
              className="self-start pt-[2px] text-[11px] cursor-pointer"
              style={{ color: "var(--accent-text)" }}
            >
              + 添加请求头
            </button>
          </div>

          {/* Adv Row 1: 温度 & Top P (Component Row NUMBER: Number / Stepper) */}
          <div className="grid grid-cols-2 gap-[8px]">
            <label className="flex flex-col gap-[6px]">
              <span
                className="text-[10.5px] font-medium tracking-[0.3px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                温度
              </span>
              <NumberStepper
                ariaLabel="温度"
                value={temperature}
                step={0.05}
                min={0}
                max={2}
                onChange={setTemperature}
              />
            </label>

            <label className="flex flex-col gap-[6px]">
              <span
                className="text-[10.5px] font-medium tracking-[0.3px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                Top P
              </span>
              <NumberStepper
                ariaLabel="Top P"
                value={topP}
                step={0.05}
                min={0}
                max={1}
                onChange={setTopP}
              />
            </label>
          </div>

          {/* Adv Row 2: 最大上下文 & 最大输出 (Component Row NUMBER: Number / Input) */}
          <div className="grid grid-cols-2 gap-[8px]">
            <label className="flex flex-col gap-[6px]">
              <span
                className="text-[10.5px] font-medium tracking-[0.3px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                最大上下文
              </span>
              <NumberField
                ariaLabel="最大上下文"
                value={maxContextTokens}
                unit="tokens"
                step={1024}
                min={1024}
                onChange={setMaxContextTokens}
              />
            </label>

            <label className="flex flex-col gap-[6px]">
              <span
                className="text-[10.5px] font-medium tracking-[0.3px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                最大输出
              </span>
              <NumberField
                ariaLabel="最大输出"
                value={maxTokens}
                unit="tokens"
                step={256}
                min={256}
                onChange={setMaxTokens}
              />
            </label>
          </div>

          {/* Adv Toggles: 流式输出 / 自动重试 / 请求日志 + 超时 */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-[2px]">
            <div className="flex items-center gap-[12px]">
              {renderMiniSwitch("流式输出", streaming, () =>
                setStreaming((v) => !v)
              )}
              {renderMiniSwitch("自动重试", autoRetry, () =>
                setAutoRetry((v) => !v)
              )}
              {renderMiniSwitch("请求日志", requestLog, () =>
                setRequestLog((v) => !v)
              )}
            </div>

            <div className="flex items-center gap-[5px]">
              <span
                className="text-[10.5px]"
                style={{ color: "var(--text-tertiary)" }}
              >
                超时
              </span>
              <NumberField
                ariaLabel="超时"
                value={timeoutSeconds}
                unit="s"
                step={5}
                min={5}
                max={600}
                compact
                className="w-[64px]"
                onChange={setTimeoutSeconds}
              />
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Edit Footer */}
      <div className="flex items-center justify-between pt-[2px]">
        <div className="flex items-center gap-[10px] min-w-0">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !baseUrl.trim() || !activePrimaryId}
            className="flex items-center gap-[4px] rounded-[5px] border px-[9px] py-[5px] text-[11.5px] font-medium cursor-pointer disabled:opacity-45 shrink-0"
            style={{
              backgroundColor: "var(--bg-app)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
            }}
          >
            {testing ? (
              <Loader2
                className="h-[10px] w-[10px] animate-spin"
                style={{ color: "var(--text-secondary)" }}
              />
            ) : (
              <PlugZap
                className="h-[10px] w-[10px]"
                style={{ color: "var(--text-secondary)" }}
              />
            )}
            <span>测试连接</span>
          </button>

          <div
            className="flex items-center gap-[4px] min-w-0"
            title={testStatus.state !== "idle" ? testStatus.detail : undefined}
          >
            <span
              className="h-[5px] w-[5px] rounded-full shrink-0"
              style={{
                backgroundColor:
                  testStatus.state === "ok"
                    ? "var(--add)"
                    : testStatus.state === "err"
                      ? "var(--del)"
                      : testing
                        ? "var(--accent-strong)"
                        : "var(--text-tertiary)",
              }}
            />
            <span
              className="truncate text-[11px]"
              style={{
                color:
                  testStatus.state === "ok"
                    ? "var(--add)"
                    : testStatus.state === "err"
                      ? "var(--del)"
                      : "var(--text-tertiary)",
              }}
            >
              {testStatus.text}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !baseUrl.trim() || !activePrimaryId}
          className="flex items-center gap-[4px] rounded-[5px] px-[10px] py-[5px] text-[11.5px] font-semibold text-white cursor-pointer disabled:opacity-45 shrink-0 transition-colors duration-200"
          style={{
            backgroundColor: savedSuccess ? "var(--add)" : "var(--accent)",
          }}
        >
          {savedSuccess ? (
            <Check className="h-[10px] w-[10px]" strokeWidth={2.5} />
          ) : saving ? (
            <Loader2 className="h-[10px] w-[10px] animate-spin" />
          ) : (
            <Plus className="h-[10px] w-[10px]" />
          )}
          <span>
            {savedSuccess
              ? "已保存"
              : saving
                ? "保存中…"
                : initial
                  ? "保存修改"
                  : "保存并启用"}
          </span>
        </button>
      </div>
    </form>
  );
}
