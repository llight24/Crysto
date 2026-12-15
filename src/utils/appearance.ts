export type UiDensity = "relaxed" | "standard" | "compact";

export interface AppearancePrefs {
  uiFont: string;
  monoFont: string;
  bodyFontSize: number;
  density: UiDensity;
  showWinControls: boolean;
  showStatusBar: boolean;
}

export const DEFAULT_APPEARANCE_PREFS: AppearancePrefs = {
  uiFont: "",
  monoFont: "",
  bodyFontSize: 14,
  density: "relaxed",
  showWinControls: true,
  showStatusBar: true,
};

const STORAGE_KEY = "crysto:appearance";

const DEFAULT_UI_FONT_STACK =
  '"Noto Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
const DEFAULT_MONO_FONT_STACK =
  '"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, monospace';

export function normalizeDensity(raw: unknown): UiDensity {
  if (raw === "relaxed" || raw === "standard" || raw === "compact") {
    return raw;
  }
  if (typeof raw === "string") {
    if (raw.includes("紧凑")) return "compact";
    if (raw.includes("标准")) return "standard";
  }
  return "relaxed";
}

export function loadAppearancePrefs(): AppearancePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
      return {
        ...DEFAULT_APPEARANCE_PREFS,
        ...parsed,
        density: normalizeDensity(parsed.density),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_APPEARANCE_PREFS };
}

export function saveAppearancePrefs(prefs: AppearancePrefs): void {
  const normalized: AppearancePrefs = {
    ...prefs,
    density: normalizeDensity(prefs.density),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  applyAppearancePrefs(normalized);
}

export function applyAppearancePrefs(prefs: AppearancePrefs): void {
  const root = document.documentElement;
  const safeUi = prefs.uiFont.trim();
  const safeMono = prefs.monoFont.trim();

  root.style.setProperty(
    "--font-ui",
    safeUi
      ? `"${safeUi.replace(/"/g, '\\"')}", ${DEFAULT_UI_FONT_STACK}`
      : DEFAULT_UI_FONT_STACK
  );
  root.style.setProperty(
    "--font-mono",
    safeMono
      ? `"${safeMono.replace(/"/g, '\\"')}", ${DEFAULT_MONO_FONT_STACK}`
      : DEFAULT_MONO_FONT_STACK
  );

  const clampedSize = Math.min(20, Math.max(12, Number(prefs.bodyFontSize) || 14));
  root.style.setProperty("--font-body-size", `${clampedSize}px`);

  // Apply density token attribute to <html> root for site-wide live switching
  root.dataset.density = normalizeDensity(prefs.density);
}
