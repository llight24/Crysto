import { PanelLeft, PanelRight, Settings, Sparkles } from "lucide-react";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";

export function TopBar() {
  const {
    leftSidebarOpen,
    setLeftSidebarOpen,
    rightSidebarOpen,
    toggleRightSidebar,
    rightPanelCollapsed,
  } = useVaultStore();
  const setSettingsDialogOpen = useSettingsStore(
    (s) => s.setSettingsDialogOpen
  );

  return (
    <header
      className="flex h-[60px] shrink-0 items-center justify-between gap-[12px] border-b px-[20px] select-none"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Left Cluster: 28x28 Gradient Logo Mark + 18px Bold Wordmark + Left Rail Toggle (Crysto 2.0) */}
      <div className="flex h-full w-[196px] items-center gap-[10px]">
        <div
          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[9px]"
          style={{
            background:
              "linear-gradient(225deg, var(--accent-strong) 0%, var(--accent) 100%)",
          }}
        >
          <Sparkles className="h-[13px] w-[13px] text-white" aria-hidden="true" />
        </div>
        <span
          className="text-[18px] font-bold tracking-[0.2px]"
          style={{ color: "var(--text-primary)" }}
        >
          Crysto
        </span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
          aria-label={leftSidebarOpen ? "折叠左侧栏" : "展开左侧栏"}
          title={leftSidebarOpen ? "折叠左侧栏" : "展开左侧栏"}
          aria-pressed={leftSidebarOpen}
          className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full border cursor-pointer transition-colors hover:opacity-90"
          style={{
            backgroundColor: leftSidebarOpen
              ? "var(--accent)"
              : "var(--bg-surface)",
            borderColor: leftSidebarOpen
              ? "var(--accent)"
              : "var(--border-default)",
            color: leftSidebarOpen ? "#FFFFFF" : "var(--text-secondary)",
          }}
        >
          <PanelLeft className="h-[15px] w-[15px]" aria-hidden="true" />
        </button>
      </div>

      {/* Right Cluster: Right Sidebar Toggle (hidden in AI-expanded mode S4abhb) + Settings */}
      <div className="flex items-center gap-[8px]">
        {!rightPanelCollapsed && (
          <button
            type="button"
            onClick={() => toggleRightSidebar()}
            aria-label={rightSidebarOpen ? "收起右侧栏" : "展开右侧栏"}
            title={rightSidebarOpen ? "收起右侧栏" : "展开右侧栏"}
            aria-pressed={rightSidebarOpen}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:opacity-90"
            style={{
              backgroundColor: rightSidebarOpen
                ? "var(--accent)"
                : "var(--bg-surface)",
              borderColor: rightSidebarOpen
                ? "var(--accent)"
                : "var(--border-default)",
              color: rightSidebarOpen ? "#FFFFFF" : "var(--text-secondary)",
            }}
          >
            <PanelRight className="h-[15px] w-[15px]" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setSettingsDialogOpen(true)}
          aria-label="打开设置"
          title="设置"
          className="flex h-[32px] w-[32px] items-center justify-center rounded-full border cursor-pointer transition-colors hover:opacity-90"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-default)",
            color: "var(--text-secondary)",
          }}
        >
          <Settings className="h-[14px] w-[14px]" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
