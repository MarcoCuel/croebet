import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Radio({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return <input {...props} type="radio"
    className={cn("absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed", className)} />;
}
