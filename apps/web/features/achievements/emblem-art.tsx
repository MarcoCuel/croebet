import Image from "next/image";
import { Icon } from "lucide-react";
import type { EarnedEmblem } from "@croebet/shared";
import { cn } from "@/lib/utils";

export function EmblemArt({ emblem, className, imageLabel }: {
  emblem: Pick<EarnedEmblem, "imageUrl" | "iconNode" | "color" | "level">;
  className?: string;
  imageLabel?: string;
}) {
  const { imageUrl, iconNode, color, level } = emblem;
  return <span aria-hidden={!(imageUrl && imageLabel)} className={cn("relative isolate grid size-12 shrink-0 place-items-center overflow-hidden rounded-panel", !imageUrl && "bg-contrast/6", className)} style={{ color: color ?? "var(--color-brand)" }}>
    {imageUrl ? <>
      <Image src={imageUrl} alt={imageLabel ?? ""} width={96} height={96} className="size-full object-contain" unoptimized />
      {level && color && <span className="pointer-events-none absolute inset-0 mix-blend-color" style={{
        backgroundColor: color, maskImage: `url("${imageUrl}")`, maskSize: "contain", maskPosition: "center", maskRepeat: "no-repeat",
      }} />}
    </> : <Icon iconNode={iconNode} className="size-6" />}
  </span>;
}

export function EmblemDetails({ emblem }: { emblem: Pick<EarnedEmblem, "name" | "description" | "level"> }) {
  return <><p className="font-semibold">{emblem.name}{emblem.level && <span className="ml-2 text-xs font-normal text-muted">Nível {emblem.level}</span>}</p>
    <p className="mt-1 text-sm text-muted">{emblem.description}</p></>;
}
