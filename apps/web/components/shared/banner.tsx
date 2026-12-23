import type { ComponentProps, ReactNode } from "react";
import { Heading } from "@/components/shared/heading";
import { cn } from "@/lib/utils";

type BannerProps = Omit<ComponentProps<"div">, "title"> & {
  title: ReactNode;
  titleAs?: "h1" | "h2";
  titleClassName?: string;
  description?: ReactNode;
  descriptionClassName?: string;
  decoration?: ReactNode;
};

export function Banner({
  title, titleAs: Title = "h2", titleClassName, description, descriptionClassName,
  decoration, children, className, ...props
}: BannerProps) {
  return (
    <div
      data-slot="banner"
      className={cn(
        "relative isolate flex min-h-74 min-w-0 flex-col items-start justify-between gap-4 overflow-hidden rounded-panel bg-surface inset-shadow-[0_0_4rem_0] inset-shadow-white/30 p-6",
        className,
      )}
      {...props}
    >
      {decoration}
      <Heading asChild variant="banner" className={titleClassName}><Title>{title}</Title></Heading>
      {description != null && <p className={cn(descriptionClassName)}>{description}</p>}
      {children}
    </div>
  );
}
