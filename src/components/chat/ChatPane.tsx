import { useCallback, useEffect, useRef, useState } from "react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Settings,
} from "lucide-react";
import { ConversationSidebar } from "./ConversationSidebar";
import { MessageList } from "./MessageList";
import { Composer } from "./Composer";
import { ResizeHandle } from "../ui/ResizeHandle";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";
import { useSettingsStore } from "../../store/useSettingsStore";

const SIDEBAR_MIN = 150;
const SIDEBAR_MAX = 300;
const MIN_CHAT_COL_PX = 424;
const SIDEBAR_STORAGE_KEY = "crysto:width-chat-rail";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function ChatPane() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [draggingRail, setDraggingRail] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(SIDEBAR_STORAGE_KEY));
      if (saved >= SIDEBAR_MIN && saved <= SIDEBAR_MAX) return saved;
    } catch {
      // ignore
    }
    return 180;
  });

  const clampSidebar = useCallback((desired: number, totalWidth: number) => {
    const dynamicMax =
      totalWidth > 0
        ? Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, totalWidth - MIN_CHAT_COL_PX))
        : SIDEBAR_MAX;
    return Math.min(dynamicMax, Math.max(SIDEBAR_MIN, desired));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        setSidebarWidth((prev) => clampSidebar(prev, w));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clampSidebar]);

  const activeConversation = useChatStore((s) =>
    s.conversations.find((c) => c.id === s.activeConversationId)
  );
  const { rightPanelCollapsed, setRightPanelCollapsed } = useVaultStore();
  const setSettingsDialogOpen = useSettingsStore((s) => s.setSettingsDialogOpen);

  return (
    <div
      ref={containerRef}
      className="flex h-full w-full overflow-hidden"
      style={{ backgroundColor: "var(--bg-panel)" }}
    >
      {/* Animated Left Conversation Rail */}
      <div
        aria-hidden={!sidebarOpen}
        className="h-full shrink-0 overflow-hidden"
        style={{
          width: sidebarOpen ? `${sidebarWidth}px` : "0px",
          opacity: sidebarOpen ? 1 : 0,
          pointerEvents: sidebarOpen ? "auto" : "none",
          transition: draggingRail
            ? "none"
            : `width 220ms ${EASE}, opacity 160ms ease`,
        }}
      >
        <ConversationSidebar width={sidebarWidth} />
      </div>

      {/* Animated Rail Resize Handle */}
      <div
        className="flex h-full shrink-0 overflow-hidden"
        style={{
          width: sidebarOpen ? "1px" : "0px",
          opacity: sidebarOpen ? 1 : 0,
          pointerEvents: sidebarOpen ? "auto" : "none",
          transition: draggingRail
            ? "none"
            : `width 220ms ${EASE}, opacity 150ms ease`,
        }}
      >
        <ResizeHandle
          onResize={(dx) => {
            const totalW = containerRef.current?.getBoundingClientRect().width ?? 0;
            setSidebarWidth((prev) => clampSidebar(prev + dx, totalW));
          }}
          onResizeEnd={() => {
            try {
              localStorage.setItem(SIDEBAR_STORAGE_KEY, String(sidebarWidth));
            } catch {
              // ignore
            }
          }}
          onDraggingChange={setDraggingRail}
          ariaLabel="调整对话列表侧栏宽度"
        />
      </div>

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Header aligned to 42px (same row height as ReviewPane Mode Bar) */}
        <div
          className="flex h-[42px] shrink-0 items-center justify-between border-b pl-3.5 pr-[10px] text-xs select-none"
          style={{
            backgroundColor: "var(--bg-panel)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? "收起对话列表" : "展开对话列表"}
              className="rounded p-1 cursor-pointer transition-colors"
              style={{ color: "var(--text-tertiary)" }}
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
            <span
              className="truncate text-[12.5px] font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              {activeConversation?.title || "笔记整理对话"}
            </span>
          </div>

          {/* Smoothly fade in Expand + Settings controls at exact same position when right panel collapses */}
          <div
            className="flex items-center gap-[4px] shrink-0"
            style={{
              opacity: rightPanelCollapsed ? 1 : 0,
              pointerEvents: rightPanelCollapsed ? "auto" : "none",
              transition: "opacity 180ms ease",
            }}
          >
            <span
              className="h-[14px] w-[1px]"
              style={{ backgroundColor: "var(--border-default)" }}
            />
            <button
              type="button"
              onClick={() => setRightPanelCollapsed(false)}
              aria-label="展开右侧面板"
              title="展开右侧面板"
              className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] cursor-pointer transition-colors hover:opacity-80"
              style={{ color: "var(--text-tertiary)" }}
            >
              <PanelRightOpen className="h-[13px] w-[13px]" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsDialogOpen(true)}
              aria-label="打开设置"
              title="设置"
              className="flex h-[26px] w-[26px] items-center justify-center rounded-[6px] border cursor-pointer transition-colors hover:opacity-90"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <Settings className="h-[14px] w-[14px]" />
            </button>
          </div>
        </div>

        <div
          key={activeConversation?.id ?? "empty-conv"}
          className="crysto-view-enter flex flex-1 flex-col min-h-0 overflow-hidden"
        >
          <MessageList />
        </div>
        <Composer />
      </div>
    </div>
  );
}
