import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Monitor,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import {
  findShortcutConflicts,
  formatKeyboardEvent,
  SHORTCUT_DEFINITIONS,
  type ShortcutId,
  type ShortcutMap,
} from "../../utils/shortcuts";

interface ShortcutsSettingsPanelProps {
  draft: ShortcutMap;
  onChange: (next: ShortcutMap) => void;
}

function renderKeyCaps(combo: string, isDanger = false) {
  const parts = combo.split("+").filter(Boolean);
  return parts.map((part, idx) => (
    <span key={`${part}-${idx}`} className="inline-flex items-center gap-[5px]">
      {idx > 0 && (
        <span
          style={{
            color: isDanger ? "var(--del-text)" : "var(--text-tertiary)",
          }}
        >
          +
        </span>
      )}
      <kbd className="font-mono text-[11px] leading-[16px] font-medium">
        {part}
      </kbd>
    </span>
  ));
}

export function ShortcutsSettingsPanel({
  draft,
  onChange,
}: ShortcutsSettingsPanelProps) {
  const [filterQuery, setFilterQuery] = useState("");
  const [recordingId, setRecordingId] = useState<ShortcutId | null>(null);

  const conflicts = useMemo(() => findShortcutConflicts(draft), [draft]);

  const filteredDefs = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return SHORTCUT_DEFINITIONS;
    return SHORTCUT_DEFINITIONS.filter((def) => {
      const combo = (draft[def.id] || "").toLowerCase();
      return (
        def.label.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        combo.includes(q)
      );
    });
  }, [filterQuery, draft]);

  useEffect(() => {
    if (!recordingId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setRecordingId(null);
        return;
      }

      // Backspace / Delete without modifiers clears the shortcut to unassigned
      if (
        (e.key === "Backspace" || e.key === "Delete") &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.metaKey
      ) {
        onChange({ ...draft, [recordingId]: "" });
        setRecordingId(null);
        return;
      }

      const formatted = formatKeyboardEvent(e);
      if (!formatted) return;

      onChange({ ...draft, [recordingId]: formatted });
      setRecordingId(null);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingId, draft, onChange]);

  return (
    <div className="flex flex-col gap-[20px]">
      {/* Search Filter & Platform Badge (exact Stitch 08_settings_shortcuts) */}
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="relative flex flex-1 min-w-[240px] items-center">
          <Search
            className="pointer-events-none absolute left-[14px] h-[15px] w-[15px]"
            style={{ color: "var(--text-tertiary)" }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            aria-label="筛选快捷键命令"
            placeholder="搜索命令名称或快捷键组合…"
            className="w-full rounded-[14px] border py-[9px] pl-[38px] pr-[30px] text-[13px] leading-[18px] outline-none transition-colors focus:border-[var(--accent)]"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
              boxShadow: "var(--shadow-island)",
            }}
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery("")}
              aria-label="清除搜索"
              className="absolute right-[10px] rounded-full p-0.5 cursor-pointer hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-tertiary)" }}
            >
              <X className="h-[13px] w-[13px]" />
            </button>
          )}
        </div>

        <span
          className="inline-flex shrink-0 items-center gap-[6px] rounded-full border px-[14px] py-[6px] font-mono text-[11px] leading-[16px] font-medium"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
          }}
        >
          <Monitor
            className="h-[14px] w-[14px]"
            style={{ color: "var(--accent)" }}
            aria-hidden="true"
          />
          <span>Windows 键位方案</span>
        </span>
      </div>

      {/* Shortcut List Card */}
      <div
        className="flex flex-col gap-[8px] rounded-[20px] border p-[14px]"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-default)",
          boxShadow: "var(--shadow-island)",
        }}
      >
        {filteredDefs.length === 0 ? (
          <div
            className="py-[24px] text-center text-[12.5px]"
            style={{ color: "var(--text-tertiary)" }}
          >
            没有匹配的快捷键命令
          </div>
        ) : (
          filteredDefs.map((def) => {
            const combo = draft[def.id] ?? "";
            const isRecording = recordingId === def.id;
            const conflict = conflicts[def.id];
            const isCustomized = combo !== def.defaultCombo;
            const isUnassigned = !combo;

            // State 1: Recording
            if (isRecording) {
              return (
                <div
                  key={def.id}
                  className="flex flex-wrap items-center justify-between gap-[12px] rounded-[14px] border px-[16px] py-[12px]"
                  style={{
                    backgroundColor: "var(--mod-bg)",
                    borderColor: "var(--accent)",
                    boxShadow: "var(--shadow-island)",
                  }}
                >
                  <div className="flex flex-col gap-[4px] min-w-0">
                    <div className="flex items-center gap-[8px]">
                      <span
                        className="text-[13px] leading-[18px] font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {def.label}
                      </span>
                      <span
                        className="rounded-full border px-[8px] py-[1px] text-[11px] leading-[16px]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--accent-line)",
                          color: "var(--accent-text)",
                        }}
                      >
                        录制中
                      </span>
                    </div>
                    <span
                      className="text-[11px] leading-[16px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      按下新的组合键完成录制，按 Esc 取消，按 Backspace 清除键位
                    </span>
                  </div>

                  <div className="flex items-center gap-[8px] shrink-0">
                    <button
                      type="button"
                      className="inline-flex items-center gap-[8px] rounded-[12px] border px-[14px] py-[6px] font-mono text-[11px] leading-[16px] font-medium"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--accent)",
                        color: "var(--accent-text)",
                        boxShadow: "var(--shadow-island)",
                      }}
                    >
                      <span
                        className="h-[8px] w-[8px] rounded-full animate-pulse"
                        style={{ backgroundColor: "var(--accent)" }}
                        aria-hidden="true"
                      />
                      <span>请按下组合键…</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecordingId(null)}
                      className="rounded-[10px] px-[10px] py-[6px] text-[11px] leading-[16px] cursor-pointer transition-colors hover:bg-[var(--bg-surface)]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      取消
                    </button>
                  </div>
                </div>
              );
            }

            // State 4: Conflict / Error
            if (conflict) {
              return (
                <div
                  key={def.id}
                  className="flex flex-col gap-[8px] rounded-[14px] border px-[16px] py-[12px]"
                  style={{
                    backgroundColor: "var(--del-bg)",
                    borderColor: "var(--del-line)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-[12px]">
                    <div className="flex flex-col gap-[4px] min-w-0">
                      <div className="flex items-center gap-[8px]">
                        <span
                          className="text-[13px] leading-[18px] font-medium"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {def.label}
                        </span>
                        <span
                          className="rounded-full border px-[8px] py-[1px] text-[11px] leading-[16px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--del-line)",
                            color: "var(--del-text)",
                          }}
                        >
                          键位冲突
                        </span>
                      </div>
                      <span
                        className="text-[11px] leading-[16px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {def.description}
                      </span>
                    </div>

                    <div className="flex items-center gap-[8px] shrink-0">
                      <button
                        type="button"
                        onClick={() => setRecordingId(def.id)}
                        className="inline-flex items-center gap-[5px] rounded-[12px] border px-[14px] py-[6px] cursor-pointer transition-colors"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--del-line)",
                          color: "var(--del-text)",
                        }}
                      >
                        {renderKeyCaps(combo, true)}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecordingId(def.id)}
                        className="rounded-[10px] border px-[10px] py-[6px] text-[11px] leading-[16px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-default)",
                          color: "var(--text-primary)",
                          boxShadow: "var(--shadow-island)",
                        }}
                      >
                        重新录制
                      </button>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-[6px] text-[11px] leading-[16px]"
                    style={{ color: "var(--del-text)" }}
                  >
                    <AlertCircle className="h-[14px] w-[14px] shrink-0" />
                    <span>
                      与「{conflict.conflictingLabels.join("、")}」快捷键 (
                      {combo}) 冲突，请更换其他组合键
                    </span>
                  </div>
                </div>
              );
            }

            // State 2 (Standard), State 3 (Customized), State 5 (Unassigned)
            return (
              <div
                key={def.id}
                className="flex flex-wrap items-center justify-between gap-[12px] rounded-[14px] border px-[16px] py-[12px]"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-default)",
                }}
              >
                <div className="flex flex-col gap-[4px] min-w-0">
                  <div className="flex items-center gap-[8px]">
                    <span
                      className="text-[13px] leading-[18px] font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {def.label}
                    </span>
                    {isCustomized && (
                      <span
                        className="rounded-full px-[8px] py-[1px] text-[11px] leading-[16px]"
                        style={{
                          backgroundColor: "var(--add-bg)",
                          color: "var(--add-text)",
                        }}
                      >
                        已自定义
                      </span>
                    )}
                  </div>
                  <span
                    className="text-[11px] leading-[16px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {def.description}
                  </span>
                </div>

                <div className="flex items-center gap-[8px] shrink-0">
                  {isUnassigned ? (
                    <button
                      type="button"
                      onClick={() => setRecordingId(def.id)}
                      className="inline-flex items-center gap-[6px] rounded-[12px] border border-dashed px-[14px] py-[6px] text-[11px] leading-[16px] cursor-pointer transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-panel)",
                        borderColor: "var(--border-strong)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      未设置 · 点击录制
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRecordingId(def.id)}
                      title="点击重新录制快捷键"
                      className="inline-flex items-center gap-[5px] rounded-[12px] border px-[14px] py-[6px] cursor-pointer transition-colors hover:border-[var(--accent)]"
                      style={{
                        backgroundColor: "var(--bg-panel)",
                        borderColor: "var(--border-default)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {renderKeyCaps(combo)}
                    </button>
                  )}

                  {isCustomized && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ ...draft, [def.id]: def.defaultCombo })
                      }
                      title="重置为默认快捷键"
                      aria-label={`重置「${def.label}」为默认快捷键`}
                      className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[10px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <RotateCcw className="h-[14px] w-[14px]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
