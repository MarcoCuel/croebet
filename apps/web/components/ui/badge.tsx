import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit items-center rounded-full font-semibold",
  {
    variants: {
      variant: {
        default: "bg-brand text-white",
        secondary: "bg-contrast/6 text-foreground",
        outline: "border-(length:--border-width-hairline) border-field-border text-muted",
      },
      size: {
        default: "px-3 py-2 text-xs",
        sm: "px-1.5 py-0.5 text-[0.625rem] leading-3",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Badge({
  className,
  variant,
  size,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  );
}
