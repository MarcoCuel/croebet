import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function PlayerCounter({ icon: Icon, children, label, className }: { icon: LucideIcon; children: ReactNode; label?: string; className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-quaternary", className)}>
    <Icon className="size-4" aria-hidden="true" />{children}
    {label && <span className="sr-only"> {label}</span>}
  </span>;
}
