import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function TableSeats({ children }: { children: ReactNode }) {
  return <ul aria-label="Assentos da mesa" role="list" className="contents">{children}</ul>;
}

export function GameTable({ className, ...props }: ComponentProps<"section">) {
  return <section {...props} className={cn("relative min-w-0", className)} />;
}

export function TableCenter({ className, ...props }: ComponentProps<"div">) {
  return <div {...props} className={cn("absolute grid place-items-center rounded-full bg-contrast/6 inset-shadow-table", className)} />;
}

export function TableMotionLayer(props: ComponentProps<"div">) {
  return <div {...props} aria-hidden="true" data-table-motion-layer className="pointer-events-none absolute inset-0 z-40" />;
}
