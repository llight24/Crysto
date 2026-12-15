import type { ReactNode } from "react";

// Keep the tree mounted so scrolling and selection survive a collapse.
export function RightRail({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className="crysto-rail grid h-full shrink-0" inert={!open}>
      <div className="flex min-w-0 h-full">{children}</div>
    </div>
  );
}
