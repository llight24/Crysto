import { useEffect } from "react";
import { TopBar } from "./components/layout/TopBar";
import { SplitPane } from "./components/layout/SplitPane";
import { ChatPane } from "./components/chat/ChatPane";
import { ReviewPane } from "./components/review/ReviewPane";
import { SettingsDialog } from "./components/settings/SettingsDialog";
import { useSettingsStore } from "./store/useSettingsStore";
import { useChatStore } from "./store/useChatStore";
import { useVaultStore } from "./store/useVaultStore";

export default function App() {
  const loadSettings = useSettingsStore((s) => s.loadAll);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const loadPendingChanges = useVaultStore((s) => s.loadPendingChanges);
  const refreshVault = useVaultStore((s) => s.refreshVault);
  const rightPanelCollapsed = useVaultStore((s) => s.rightPanelCollapsed);
  const leftSidebarOpen = useVaultStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useVaultStore((s) => s.rightSidebarOpen);

  useEffect(() => {
    (async () => {
      await loadSettings();
      await Promise.all([
        loadConversations(),
        loadPendingChanges(),
        refreshVault(),
      ]);
    })();
  }, [loadSettings, loadConversations, loadPendingChanges, refreshVault]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      <TopBar />
      <SplitPane
        left={<ChatPane />}
        right={<ReviewPane />}
        rightCollapsed={rightPanelCollapsed}
        initialLeftPercent={42}
        minLeftPx={leftSidebarOpen ? 460 : 280}
        minRightPx={rightSidebarOpen ? 640 : 380}
      />
      <SettingsDialog />
    </div>
  );
}
