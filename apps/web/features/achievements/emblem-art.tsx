import Image from "next/image";
import { Icon } from "lucide-react";
import type { EarnedEmblem } from "@croebet/shared";
import { cn } from "@/lib/utils";

export function EmblemArt({ emblem, className, imageLabel }: {
  emblem: Pick<EarnedEmblem, "imageUrl" | "iconNode" | "color">;
  className?: string;
  imageLabel?: string;
}) {
  const { imageUrl, iconNode, color } = emblem;
  return <span aria-hidden={!(imageUrl && imageLabel)} className={cn("grid size-16 shrink-0 place-items-center overflow-hidden rounded-panel", !imageUrl && "bg-contrast/6", className)}>
    {imageUrl
      ? <Image src={imageUrl} alt={imageLabel ?? ""} width={96} height={96} className="size-full object-contain" unoptimized />
      : <Icon iconNode={iconNode} className="size-8" style={{ color: color ?? "var(--color-brand)" }} />}
  </span>;
}

export function EmblemDetails({ emblem }: { emblem: Pick<EarnedEmblem, "name" | "description" | "level"> }) {
  return <><p className="font-semibold">{emblem.name}{emblem.level && <span className="ml-2 text-xs font-normal text-muted">Nível {emblem.level}</span>}</p>
    <p className="mt-1 text-sm text-muted">{emblem.description}</p></>;
}
