"use client";

import * as AvatarPrimitive from "@radix-ui/react-avatar";
import Image from "next/image";
import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

const avatarSizes = {
  "2xs": "size-5 text-[0.5625rem]",
  xs: "size-6 text-[0.625rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-24 text-3xl",
};

export type AvatarSize = keyof typeof avatarSizes;

export function Avatar({
  size = "md",
  className,
  ...props
}: ComponentProps<typeof AvatarPrimitive.Root> & { size?: AvatarSize }) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn(
        "relative flex shrink-0 overflow-visible rounded-full backdrop-blur-md before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:inset-shadow-primary-button",
        avatarSizes[size],
        className,
      )}
      {...props}
    />
  );
}

type AvatarImageProps = Omit<ComponentProps<typeof Image>, "src" | "alt"> & {
  src?: string;
  alt?: string;
};

export function AvatarImage({ src, alt = "", ...props }: AvatarImageProps) {
  return src ? <RenderedAvatarImage key={src} src={src} alt={alt} {...props} /> : null;
}

function RenderedAvatarImage({ className, onError, alt, ...props }: AvatarImageProps & { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <Image
      {...props}
      alt={alt}
      unoptimized
      loading="eager"
      width={props.width ?? 256}
      height={props.height ?? 256}
      data-slot="avatar-image"
      data-avatar-visible={!failed}
      className={cn("peer size-full rounded-[inherit] object-cover", className, failed && "hidden")}
      onError={event => { setFailed(true); onError?.(event); }}
    />
  );
}

export function AvatarFallback({
  className,
  ...props
}: ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        "grid size-full place-items-center rounded-[inherit] bg-contrast/10 text-white font-semibold peer-data-[avatar-visible=true]:hidden",
        className,
      )}
      {...props}
    />
  );
}
