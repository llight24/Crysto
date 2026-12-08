import { Sparkles } from "lucide-react";

export function TopBar() {
  return (
    <header
      className="flex h-[44px] shrink-0 items-center justify-between border-b px-[12px] select-none"
      style={{
        backgroundColor: "var(--bg-panel)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Left Cluster: Gradient Logo Mark + Wordmark (exact Crysto.pen Top Bar) */}
      <div className="flex items-center gap-[10px]">
        <div
          className="flex h-[22px] w-[22px] items-center justify-center rounded-[7px] shrink-0"
          style={{
            background: "linear-gradient(225deg, #6FA5F5 0%, #1E5FC9 100%)",
          }}
        >
          <Sparkles className="h-[13px] w-[13px] text-white" />
        </div>
        <span
          className="text-[13.5px] font-semibold tracking-[0.2px]"
          style={{ color: "var(--text-primary)" }}
        >
          Crysto
        </span>
      </div>
    </header>
  );
}
