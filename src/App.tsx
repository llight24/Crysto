import { useEffect } from "react";
import { TopBar } from "./components/layout/TopBar";
import { ConversationSidebar } from "./components/chat/ConversationSidebar";
import { ChatPane } from "./components/chat/ChatPane";
import { ReviewPane } from "./components/review/ReviewPane";
import { VaultExplorer } from "./components/review/VaultExplorer";
import { GitHistoryView } from "./components/review/GitHistoryView";
import { SettingsDialog } from "./components/settings/SettingsDialog";
import { useSettingsStore } from "./store/useSettingsStore";
import { useChatStore } from "./store/useChatStore";
import { useVaultStore } from "./store/useVaultStore";
import {
  applyAppearancePrefs,
  loadAppearancePrefs,
} from "./utils/appearance";
import {
  loadShortcuts,
  matchesShortcut,
  onShortcutsChanged,
} from "./utils/shortcuts";

export default function App() {
  const loadSettings = useSettingsStore((s) => s.loadAll);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const loadPendingChanges = useVaultStore((s) => s.loadPendingChanges);
  const refreshVault = useVaultStore((s) => s.refreshVault);
  const activeRightMode = useVaultStore((s) => s.activeRightMode);

  useEffect(() => {
    applyAppearancePrefs(loadAppearancePrefs());
    (async () => {
      await loadSettings();
      await Promise.all([
        loadConversations(),
        loadPendingChanges(),
        refreshVault(),
      ]);
    })();
  }, [loadSettings, loadConversations, loadPendingChanges, refreshVault]);

  // Disable default browser/WebView2 context menu across the app
  // (custom component context menus like block handle menu still run first)
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  // Global user-configurable keyboard shortcuts
  useEffect(() => {
    let shortcuts = loadShortcuts();
    const unsubscribe = onShortcutsChanged((next) => {
      shortcuts = next;
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (useSettingsStore.getState().settingsDialogOpen) return;

      if (shortcuts.openSettings && matchesShortcut(e, shortcuts.openSettings)) {
        e.preventDefault();
        useSettingsStore.getState().setSettingsDialogOpen(true);
        return;
      }

      if (
        shortcuts.newConversation &&
        matchesShortcut(e, shortcuts.newConversation)
      ) {
        e.preventDefault();
        useVaultStore.getState().setActiveRightMode("review");
        void useChatStore.getState().createConversation();
        return;
      }

      if (
        shortcuts.openGitHistory &&
        matchesShortcut(e, shortcuts.openGitHistory)
      ) {
        e.preventDefault();
        useVaultStore.getState().setActiveRightMode("history");
        return;
      }

      if (shortcuts.acceptChange && matchesShortcut(e, shortcuts.acceptChange)) {
        const vault = useVaultStore.getState();
        if (vault.activeRightMode === "review" && vault.activeChangeId) {
          e.preventDefault();
          void vault.acceptChange(vault.activeChangeId);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden"
      style={{
        backgroundColor: "var(--bg-canvas)",
        paddingLeft: "var(--shell-pad)",
        paddingRight: "var(--shell-pad)",
        paddingBottom: "var(--shell-pad)",
      }}
    >
      {/* Top draggable region covering outer top/side/bottom margins around TopBar */}
      <div
        data-tauri-drag-region
        className="shrink-0"
        style={{
          marginLeft: "calc(var(--shell-pad) * -1)",
          marginRight: "calc(var(--shell-pad) * -1)",
          padding: "var(--shell-pad)",
        }}
      >
        <TopBar />
      </div>

      {/* Mode 1: Diff Review Workspace — 3-Pane Floating Island Grid (268px | 420px | 1fr) */}
      {activeRightMode === "review" && (
        <div
          className="flex-1 min-h-0 grid grid-cols-[268px_420px_1fr]"
          style={{ gap: "var(--pane-gap)" }}
        >
          <ConversationSidebar />
          <ChatPane />
          <ReviewPane mode="review" />
        </div>
      )}

      {/* Mode 2: Vault Reader — 2-Pane Floating Island Grid (308px | 1fr) */}
      {activeRightMode === "vault" && (
        <div
          className="flex-1 min-h-0 grid grid-cols-[308px_1fr]"
          style={{ gap: "var(--pane-gap)" }}
        >
          <VaultExplorer />
          <ReviewPane mode="vault" />
        </div>
      )}

      {/* Mode 3: Git History & Rollback — 2-Pane Floating Island Grid (360px | 1fr) */}
      {activeRightMode === "history" && (
        <div
          className="flex-1 min-h-0 grid grid-cols-[360px_1fr]"
          style={{ gap: "var(--pane-gap)" }}
        >
          <GitHistoryView />
        </div>
      )}

      <SettingsDialog />
    </div>
  );
}
