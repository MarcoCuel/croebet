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

export function TableLocalHand({ children }: ComponentProps<"div">) {
  if (!children) return null;
  return <div className="relative z-10 mx-auto -mt-4 grid w-full max-w-[56rem] justify-items-center">{children}</div>;
}
