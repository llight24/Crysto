import { useCallback, useEffect, useRef, useState } from "react";
import { FileDiff, Maximize2, Minimize2 } from "lucide-react";
import { ConversationSidebar } from "./ConversationSidebar";
import { MessageList } from "./MessageList";
import { Composer } from "./Composer";
import { ResizeHandle } from "../ui/ResizeHandle";
import { useChatStore } from "../../store/useChatStore";
import { useVaultStore } from "../../store/useVaultStore";

const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 300;
const MIN_CHAT_COL_PX = 280;
const SIDEBAR_STORAGE_KEY = "crysto:width-chat-rail";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function ChatPane() {
  const {
    leftSidebarOpen,
    pendingChanges,
    rightPanelCollapsed,
    setActiveRightMode,
    setRightPanelCollapsed,
  } = useVaultStore();
  const [floatingOpen, setFloatingOpen] = useState(false);
  const [draggingRail, setDraggingRail] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(SIDEBAR_STORAGE_KEY));
      if (saved >= SIDEBAR_MIN && saved <= SIDEBAR_MAX) return saved;
    } catch {
      // ignore
    }
    return 216;
  });

  useEffect(() => {
    if (leftSidebarOpen) setFloatingOpen(false);
  }, [leftSidebarOpen]);

  const clampSidebar = useCallback((desired: number, totalWidth: number) => {
    const dynamicMax =
      totalWidth > 0
        ? Math.max(
            SIDEBAR_MIN,
            Math.min(SIDEBAR_MAX, totalWidth - MIN_CHAT_COL_PX)
          )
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

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full overflow-hidden"
      style={{ backgroundColor: "var(--bg-panel)" }}
    >
      {/* Docked Left Conversation Rail (216px, bg-rail, exact Crysto 2.0 spec) */}
      <div
        aria-hidden={!leftSidebarOpen}
        className="h-full shrink-0 overflow-hidden"
        style={{
          width: leftSidebarOpen ? `${sidebarWidth}px` : "0px",
          opacity: leftSidebarOpen ? 1 : 0,
          pointerEvents: leftSidebarOpen ? "auto" : "none",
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
          width: leftSidebarOpen ? "1px" : "0px",
          opacity: leftSidebarOpen ? 1 : 0,
          pointerEvents: leftSidebarOpen ? "auto" : "none",
          transition: draggingRail
            ? "none"
            : `width 220ms ${EASE}, opacity 150ms ease`,
        }}
      >
        <ResizeHandle
          onResize={(dx) => {
            const totalW =
              containerRef.current?.getBoundingClientRect().width ?? 0;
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

      {/* Left-edge hover trigger & Floating Conversation Rail when collapsed (Crysto 2.0 左侧栏悬浮) */}
      {!leftSidebarOpen && (
        <>
          <div
            onMouseEnter={() => setFloatingOpen(true)}
            className="fixed left-0 top-[60px] bottom-0 z-30 w-[14px]"
            aria-hidden="true"
          />
          <div
            onMouseLeave={() => setFloatingOpen(false)}
            className="fixed left-[14px] top-[62px] bottom-[14px] z-40"
            style={{
              opacity: floatingOpen ? 1 : 0,
              transform: floatingOpen ? "translateX(0)" : "translateX(-12px)",
              pointerEvents: floatingOpen ? "auto" : "none",
              transition: `opacity 180ms ease, transform 200ms ${EASE}`,
            }}
          >
            <ConversationSidebar floating />
          </div>
        </>
      )}

      {/* Chat Column (bg-app, exact Crysto 2.0 spec) */}
      <div
        className="flex flex-1 flex-col min-w-0 h-full overflow-hidden"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        {/* Chat Header (52px, bg-input, border-default, px=18) */}
        <div
          className="flex h-[52px] shrink-0 items-center justify-between gap-[6px] border-b px-[18px] select-none"
          style={{
            backgroundColor: "var(--bg-input)",
            borderColor: "var(--border-default)",
          }}
        >
          <div className="flex items-center gap-[7px] min-w-0">
            <span
              className="truncate text-[15px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {activeConversation?.title || "笔记整理对话"}
            </span>
            {pendingChanges.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRightPanelCollapsed(false);
                  setActiveRightMode("review");
                }}
                className="flex shrink-0 items-center gap-[4px] rounded-full px-[6px] py-[2px] text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-text)",
                }}
              >
                <FileDiff className="h-[10px] w-[10px]" aria-hidden="true" />
                <span>{pendingChanges.length} 项变更</span>
              </button>
            )}
          </div>

          {/* Chat Header Actions: 展开 AI 对话 / 恢复分栏 (exact Crysto 2.0 yaee5 & S4abhb) */}
          <div className="flex items-center gap-[4px] shrink-0">
            <button
              type="button"
              onClick={() => setRightPanelCollapsed(!rightPanelCollapsed)}
              aria-label={rightPanelCollapsed ? "恢复分栏" : "展开 AI 对话"}
              title={rightPanelCollapsed ? "恢复分栏" : "展开 AI 对话"}
              className="flex h-[26px] w-[26px] items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-tertiary)" }}
            >
              {rightPanelCollapsed ? (
                <Minimize2 className="h-[14px] w-[14px]" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-[14px] w-[14px]" aria-hidden="true" />
              )}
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
