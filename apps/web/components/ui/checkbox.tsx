import type { ComponentProps } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type CheckboxProps = Omit<ComponentProps<"input">, "type"> & {
  indicatorClassName?: string;
};

export function Checkbox({ className, indicatorClassName, ...props }: CheckboxProps) {
  return (
    <span className={cn("relative inline-flex size-5 shrink-0", className)}>
      <input
        {...props}
        type="checkbox"
        data-slot="checkbox"
        className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span
        aria-hidden="true"
        data-slot="checkbox-indicator"
        className={cn(
          "pointer-events-none absolute top-0 left-0 grid size-5 place-items-center rounded-sm border border-contrast/30 bg-surface text-transparent",
          "peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-50",
          indicatorClassName,
        )}
      >
        <Check className="size-3.5" />
      </span>
    </span>
  );
}
