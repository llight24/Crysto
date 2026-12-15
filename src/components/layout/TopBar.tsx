import { useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronsUpDown,
  Database,
  FileDiff,
  FolderOpen,
  History,
  Minus,
  Moon,
  Search,
  Settings,
  Square,
  Sun,
  X,
} from "lucide-react";
import { useVaultStore, type RightPaneMode } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { FileNode } from "../../types/vault";
import { CrystoLogo } from "../ui/CrystoLogo";
import { VaultMenu } from "../chat/VaultMenu";
import { GlobalSearchDialog } from "./GlobalSearchDialog";
import {
  loadShortcuts,
  matchesShortcut,
  onShortcutsChanged,
} from "../../utils/shortcuts";
import {
  elasticTabIndicator,
  type ElasticTabController,
} from "../../utils/elasticTabIndicator";

function countMarkdownFiles(nodes: FileNode[]): number {
  let count = 0;
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) count += countMarkdownFiles(n.children);
    } else {
      count += 1;
    }
  }
  return count;
}

export function TopBar() {
  const {
    fileTree,
    pendingChanges,
    activeRightMode,
    setActiveRightMode,
    setRightPanelCollapsed,
  } = useVaultStore();
  const { settings, savedVaults, setTheme, setSettingsDialogOpen } =
    useSettingsStore();
  const [vaultMenuOpen, setVaultMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const tablistRef = useRef<HTMLDivElement>(null);
  const etiRef = useRef<ElasticTabController | null>(null);
  const modeOrder: RightPaneMode[] = ["review", "vault", "history"];

  useEffect(() => {
    const tablist = tablistRef.current;
    if (!tablist) return;
    const controller = elasticTabIndicator(tablist, {
      leadStiffness: 300,
      leadDamping: 20,
      trailStiffness: 90,
      trailDamping: 17,
    });
    etiRef.current = controller;
    return () => {
      controller.destroy();
      etiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const idx = modeOrder.indexOf(activeRightMode);
    if (idx >= 0) {
      etiRef.current?.select(idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRightMode]);

  // Keep indicator width aligned when pending badge appears/changes
  useEffect(() => {
    etiRef.current?.syncLayout();
  }, [pendingChanges.length]);

  const noteCount = useMemo(() => countMarkdownFiles(fileTree), [fileTree]);

  const activeVaultEntry = savedVaults.find(
    (v) => v.path === settings.vaultPath
  );
  const vaultDisplayName = activeVaultEntry?.name
    ? activeVaultEntry.name
    : settings.vaultPath
      ? settings.vaultPath.split(/[\\/]/).filter(Boolean).pop() ||
        settings.vaultPath
      : "选择本地笔记库…";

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

  const handleSelectMode = (mode: RightPaneMode) => {
    setActiveRightMode(mode);
    setRightPanelCollapsed(false);
  };

  const handleGlobalSearch = () => {
    setSearchOpen(true);
  };

  const [searchShortcut, setSearchShortcut] = useState(
    () => loadShortcuts().globalSearch
  );

  useEffect(() => {
    return onShortcutsChanged((next) => setSearchShortcut(next.globalSearch));
  }, []);

  // Global search shortcut (follows user-configured shortcut, default Ctrl+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (useSettingsStore.getState().settingsDialogOpen) return;
      if (searchShortcut && matchesShortcut(e, searchShortcut)) {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchShortcut]);

  const handleMinimize = () => {
    try {
      void getCurrentWindow().minimize();
    } catch {
      // ignore in pure web preview
    }
  };

  const handleToggleMaximize = () => {
    try {
      void getCurrentWindow().toggleMaximize();
    } catch {
      // ignore in pure web preview
    }
  };

  const handleCloseWindow = () => {
    try {
      void getCurrentWindow().close();
    } catch {
      // ignore in pure web preview
    }
  };

  const modeTabs: Array<{
    id: RightPaneMode;
    label: string;
    icon: typeof FileDiff;
    badge: number | null;
  }> = [
    {
      id: "review",
      label: "变更审阅",
      icon: FileDiff,
      badge: pendingChanges.length > 0 ? pendingChanges.length : null,
    },
    {
      id: "vault",
      label: "笔记库",
      icon: FolderOpen,
      badge: null,
    },
    {
      id: "history",
      label: "Git 历史回档",
      icon: History,
      badge: null,
    },
  ];

  return (
    <header
      data-tauri-drag-region
      className="crysto-island z-30 flex items-center justify-between gap-[16px] shrink-0 select-none"
      style={{
        padding: "var(--topbar-py) var(--topbar-px)",
      }}
    >
      {/* Left Cluster: Brand + Vault Switcher (exact Stitch 01_workspace) */}
      <div className="flex items-center gap-[16px] min-w-0">
        <div
          data-tauri-drag-region
          className="flex items-center gap-[10px] shrink-0"
        >
          <CrystoLogo className="h-[28px] w-[28px] shrink-0" />
          <span
            data-tauri-drag-region
            className="text-[16px] leading-[24px] font-semibold tracking-tight"
            style={{ color: "var(--text-primary)" }}
          >
            Crysto
          </span>
        </div>

        <span
          className="text-[14px] shrink-0"
          style={{ color: "var(--border-strong)" }}
          aria-hidden="true"
        >
          /
        </span>

        <VaultMenu
          open={vaultMenuOpen}
          onOpenChange={setVaultMenuOpen}
          trigger={
            <button
              type="button"
              onClick={() => setVaultMenuOpen((v) => !v)}
              title={settings.vaultPath || "点击切换或添加本地 Markdown 笔记库"}
              className="inline-flex items-center gap-[10px] rounded-full border px-[16px] py-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: "var(--bg-panel)",
                borderColor: vaultMenuOpen
                  ? "var(--accent)"
                  : "var(--border-default)",
                boxShadow: "var(--shadow-island)",
              }}
            >
              <Database
                className="h-[15px] w-[15px] shrink-0"
                style={{
                  color: settings.vaultPath
                    ? "var(--accent)"
                    : "var(--warn-text)",
                }}
                aria-hidden="true"
              />
              <span
                className="truncate max-w-[180px] font-mono text-[12px] leading-[19px]"
                style={{
                  color: settings.vaultPath
                    ? "var(--text-primary)"
                    : "var(--warn-text)",
                }}
              >
                {vaultDisplayName}
              </span>
              {settings.vaultPath && (
                <span
                  className="shrink-0 whitespace-nowrap text-[11px] leading-[16px] tabular-nums"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {noteCount.toLocaleString()} 篇
                </span>
              )}
              <ChevronsUpDown
                className="h-[14px] w-[14px] shrink-0"
                style={{ color: "var(--text-tertiary)" }}
                aria-hidden="true"
              />
            </button>
          }
        />
      </div>

      {/* Center Cluster: Primary Workspace Mode Switcher */}
      <div
        ref={tablistRef}
        role="tablist"
        aria-label="工作区视图"
        className="eti-tabs inline-flex items-center gap-[6px] rounded-full border p-[6px] shrink-0"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <span className="eti-bar" aria-hidden="true" />
        {modeTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeRightMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectMode(tab.id)}
              className="eti-tab inline-flex items-center gap-[6px] rounded-full border px-[16px] py-[6px] text-[13px] leading-[18px] font-medium whitespace-nowrap cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                color: active ? "var(--accent-text)" : "var(--text-secondary)",
              }}
            >
              <Icon className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
              <span className="eti-label" data-text={tab.label}>
                {tab.label}
              </span>
              {tab.badge !== null && (
                <span
                  className="inline-flex items-center justify-center rounded-full px-[6px] font-mono text-[11px] leading-[16px] font-medium tabular-nums"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "#FFFFFF",
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right Cluster: Global Search + Theme + Settings + Windows Controls */}
      <div className="flex items-center gap-[10px] shrink-0">
        <button
          type="button"
          onClick={handleGlobalSearch}
          className="inline-flex items-center gap-[16px] rounded-full border px-[16px] py-[6px] cursor-pointer transition-colors hover:border-[var(--border-strong)]"
          style={{
            backgroundColor: "var(--bg-input)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
            boxShadow: "var(--shadow-island)",
          }}
        >
          <span className="inline-flex items-center gap-[6px]">
            <Search className="h-[14px] w-[14px]" aria-hidden="true" />
            <span className="text-[11px] leading-[16px]">搜索笔记或标签</span>
          </span>
          {searchShortcut && (
            <kbd
              className="rounded-[8px] border px-[6px] font-mono text-[11px] leading-[16px] font-medium"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {searchShortcut}
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={effectiveDark ? "切换到浅色模式" : "切换到深色模式"}
          title={effectiveDark ? "切换到浅色模式" : "切换到深色模式"}
          className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            backgroundColor: "var(--bg-surface)",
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
          onClick={() => setSettingsDialogOpen(true)}
          aria-label="打开设置"
          title="偏好设置"
          className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
            boxShadow: "var(--shadow-island)",
          }}
        >
          <Settings className="h-[16px] w-[16px]" aria-hidden="true" />
        </button>

        <div
          className="flex items-center gap-[4px] border-l pl-[10px]"
          style={{ borderColor: "var(--border-default)" }}
          role="group"
          aria-label="Windows 窗口控制"
        >
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="最小化窗口"
            className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[10px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <Minus className="h-[14px] w-[14px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            aria-label="最大化窗口"
            className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[10px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <Square className="h-[12px] w-[12px]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleCloseWindow}
            aria-label="关闭窗口"
            className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[10px] cursor-pointer transition-colors hover:bg-[var(--del-bg)] hover:text-[var(--del-text)]"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="h-[14px] w-[14px]" aria-hidden="true" />
          </button>
        </div>
        <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      </div>
    </header>
  );
}
