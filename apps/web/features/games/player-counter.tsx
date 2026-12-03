import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function PlayerCounter({ icon: Icon, children, label }: { icon: LucideIcon; children: ReactNode; label?: string }) {
  return <span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-quaternary">
    <Icon className="size-4" aria-hidden="true" />{children}
    {label && <span className="sr-only"> {label}</span>}
  </span>;
}
