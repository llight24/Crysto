export type ShortcutId =
  | "globalSearch"
  | "newConversation"
  | "acceptChange"
  | "saveNote"
  | "insertWikiLink"
  | "openGitHistory"
  | "openSettings";

export interface ShortcutDefinition {
  id: ShortcutId;
  label: string;
  description: string;
  defaultCombo: string;
}

export type ShortcutMap = Record<ShortcutId, string>;

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: "globalSearch",
    label: "全局搜索笔记或标签",
    description: "打开顶部命令与全文检索面板，按 Esc 取消",
    defaultCombo: "Ctrl+K",
  },
  {
    id: "newConversation",
    label: "新建 AI 对话",
    description: "在左侧工作区快速开启新的知识整理会话",
    defaultCombo: "Ctrl+N",
  },
  {
    id: "acceptChange",
    label: "接受并写入变更",
    description: "确认右侧 Diff 提案并自动生成 Git 快照",
    defaultCombo: "Ctrl+Enter",
  },
  {
    id: "saveNote",
    label: "保存当前笔记",
    description: "立即将编辑器中的更改写入本地磁盘",
    defaultCombo: "Ctrl+S",
  },
  {
    id: "insertWikiLink",
    label: "快速插入双向链接",
    description: "在所见即所得编辑器中插入 [[笔记引用]]",
    defaultCombo: "Ctrl+Shift+L",
  },
  {
    id: "openGitHistory",
    label: "整库 Git 快照回档",
    description: "快速打开版本回档面板恢复历史提交",
    defaultCombo: "",
  },
  {
    id: "openSettings",
    label: "打开偏好设置",
    description: "快速调出模型、笔记库、外观与快捷键设置窗口",
    defaultCombo: "Ctrl+,",
  },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = SHORTCUT_DEFINITIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.defaultCombo;
    return acc;
  },
  {} as ShortcutMap
);

const STORAGE_KEY = "crysto:shortcuts";
const CHANGE_EVENT = "crysto:shortcuts-changed";

export function normalizeCombo(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts = trimmed
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";

  const mods: string[] = [];
  let key = "";
  for (const p of parts) {
    const low = p.toLowerCase();
    if (low === "ctrl" || low === "control") {
      if (!mods.includes("Ctrl")) mods.push("Ctrl");
    } else if (low === "alt" || low === "option") {
      if (!mods.includes("Alt")) mods.push("Alt");
    } else if (low === "shift") {
      if (!mods.includes("Shift")) mods.push("Shift");
    } else if (low === "meta" || low === "win" || low === "cmd") {
      if (!mods.includes("Win")) mods.push("Win");
    } else {
      key = p.length === 1 ? p.toUpperCase() : p;
    }
  }
  if (!key) return "";
  return [...mods, key].join("+");
}

export function loadShortcuts(): ShortcutMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ShortcutMap>;
      const next = { ...DEFAULT_SHORTCUTS };
      for (const def of SHORTCUT_DEFINITIONS) {
        if (typeof parsed[def.id] === "string") {
          next[def.id] = normalizeCombo(parsed[def.id] as string);
        }
      }
      return next;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SHORTCUTS };
}

export function saveShortcuts(map: ShortcutMap): void {
  const clean: ShortcutMap = { ...DEFAULT_SHORTCUTS };
  for (const def of SHORTCUT_DEFINITIONS) {
    clean[def.id] = normalizeCombo(map[def.id] ?? "");
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: clean }));
}

export function onShortcutsChanged(cb: (map: ShortcutMap) => void): () => void {
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<ShortcutMap>).detail;
    cb(detail ?? loadShortcuts());
  };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

const MODIFIER_KEYS = new Set([
  "Control",
  "Shift",
  "Alt",
  "Meta",
  "OS",
  "Dead",
  "Process",
]);

function normalizeEventKey(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  if (e.key === " ") return "Space";
  if (e.key === "ArrowUp") return "Up";
  if (e.key === "ArrowDown") return "Down";
  if (e.key === "ArrowLeft") return "Left";
  if (e.key === "ArrowRight") return "Right";
  if (e.key.length === 1) return e.key.toUpperCase();
  return e.key;
}

/** Format a KeyboardEvent into a normalized Windows shortcut string (e.g. "Ctrl+Shift+K") */
export function formatKeyboardEvent(e: KeyboardEvent): string | null {
  const key = normalizeEventKey(e);
  if (!key) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Win");

  // Require at least one modifier unless it's a function key (F1-F12)
  const isFunctionKey = /^F([1-9]|1[0-2])$/.test(key);
  if (parts.length === 0 && !isFunctionKey) return null;

  parts.push(key);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  const norm = normalizeCombo(combo);
  if (!norm) return false;
  const pressed = formatKeyboardEvent(e);
  return pressed !== null && pressed.toLowerCase() === norm.toLowerCase();
}

export interface ShortcutConflictInfo {
  conflictingIds: ShortcutId[];
  conflictingLabels: string[];
}

export function findShortcutConflicts(
  map: ShortcutMap
): Partial<Record<ShortcutId, ShortcutConflictInfo>> {
  const byCombo = new Map<string, ShortcutDefinition[]>();
  for (const def of SHORTCUT_DEFINITIONS) {
    const combo = normalizeCombo(map[def.id] ?? "").toLowerCase();
    if (!combo) continue;
    const list = byCombo.get(combo) ?? [];
    list.push(def);
    byCombo.set(combo, list);
  }

  const conflicts: Partial<Record<ShortcutId, ShortcutConflictInfo>> = {};
  for (const defs of byCombo.values()) {
    if (defs.length < 2) continue;
    for (const def of defs) {
      const others = defs.filter((d) => d.id !== def.id);
      conflicts[def.id] = {
        conflictingIds: others.map((o) => o.id),
        conflictingLabels: others.map((o) => o.label),
      };
    }
  }
  return conflicts;
}
