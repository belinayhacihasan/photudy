import type { ReactNode } from "react";

export default function AeroChip({ children }: { children: ReactNode }) {
  return <span className="gel gel-white inline-block px-3 py-1 text-[11px] uppercase">{children}</span>;
}
