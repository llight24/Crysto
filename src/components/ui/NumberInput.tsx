import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

function roundStep(value: number, step: number): number {
  const decimals = (step.toString().split(".")[1] || "").length;
  return Number(value.toFixed(decimals));
}

function clamp(value: number, min?: number, max?: number): number {
  let v = value;
  if (min !== undefined) v = Math.max(min, v);
  if (max !== undefined) v = Math.min(max, v);
  return v;
}

interface NumberStepperProps {
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * 1:1 replica of Crysto.pen "Number / Stepper" (Component Row NUMBER):
 * h=30, r=6, bg-input, border-default (accent-line on focus),
 * px=[0, 8, 0, 9], mono 11px value + 12px vertical 12x11 chevron-up/down buttons.
 */
export function NumberStepper({
  value,
  onChange,
  step = 0.05,
  min,
  max,
  className = "",
  ariaLabel,
}: NumberStepperProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      const next = roundStep(clamp(parsed, min, max), step);
      onChange(next);
      setDraft(String(next));
    } else {
      setDraft(String(value));
    }
  };

  const nudge = (dir: 1 | -1) => {
    const base = Number.isFinite(Number(draft)) ? Number(draft) : value;
    const next = roundStep(clamp(base + dir * step, min, max), step);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div
      className={`flex h-[36px] w-full items-center rounded-[6px] border px-[11px] transition-colors ${className}`}
      style={{
        backgroundColor: "var(--bg-input)",
        borderColor: focused ? "var(--accent-line)" : "var(--border-default)",
      }}
    >
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setDraft(val);
          const parsed = Number(val);
          if (val.trim() !== "" && !val.endsWith(".") && Number.isFinite(parsed)) {
            onChange(clamp(parsed, min, max));
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            nudge(1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            nudge(-1);
          } else if (e.key === "Enter") {
            commit(draft);
            e.currentTarget.blur();
          }
        }}
        className="crysto-number-input flex-1 min-w-0 bg-transparent font-mono text-[13px] outline-none"
        style={{ color: "var(--text-primary)" }}
      />

      <div className="flex w-[12px] shrink-0 flex-col items-center">
        <button
          type="button"
          tabIndex={-1}
          aria-label="增加数值"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => nudge(1)}
          className="flex h-[11px] w-[12px] items-center justify-center rounded-[2px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
        >
          <ChevronUp className="h-[8px] w-[8px]" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="减少数值"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => nudge(-1)}
          className="flex h-[11px] w-[12px] items-center justify-center rounded-[2px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
        >
          <ChevronDown className="h-[8px] w-[8px]" />
        </button>
      </div>
    </div>
  );
}

interface NumberFieldProps {
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * 1:1 replica of Crysto.pen "Number / Input" (Component Row NUMBER):
 * Standard: h=30, r=6, px=9, gap=6, mono 11px value + mono 9px unit.
 * Compact (Timeout Box): h=26, r=5, px=7, gap=4, mono 10.5px value + mono 9px unit.
 */
export function NumberField({
  value,
  onChange,
  unit,
  step = 1,
  min,
  max,
  compact = false,
  className = "",
  ariaLabel,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = (raw: string) => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      const next = roundStep(clamp(parsed, min, max), step);
      onChange(next);
      setDraft(String(next));
    } else {
      setDraft(String(value));
    }
  };

  const nudge = (dir: 1 | -1) => {
    const base = Number.isFinite(Number(draft)) ? Number(draft) : value;
    const next = roundStep(clamp(base + dir * step, min, max), step);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div
      className={`flex items-center border transition-colors ${
        compact
          ? "h-[26px] rounded-[5px] gap-[4px] px-[7px]"
          : "h-[36px] w-full rounded-[6px] gap-[6px] px-[11px]"
      } ${className}`}
      style={{
        backgroundColor: "var(--bg-input)",
        borderColor: focused ? "var(--accent-line)" : "var(--border-default)",
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setDraft(val);
          const parsed = Number(val);
          if (val.trim() !== "" && Number.isFinite(parsed)) {
            onChange(clamp(parsed, min, max));
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            nudge(1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            nudge(-1);
          } else if (e.key === "Enter") {
            commit(draft);
            e.currentTarget.blur();
          }
        }}
        className={`crysto-number-input flex-1 min-w-0 bg-transparent font-mono outline-none ${
          compact ? "text-[12px]" : "text-[13px]"
        }`}
        style={{ color: "var(--text-primary)" }}
      />

      {unit && (
        <span
          className="shrink-0 font-mono text-[10.5px] select-none"
          style={{ color: "var(--text-tertiary)" }}
        >
          {unit}
        </span>
      )}
    </div>
  );
}
