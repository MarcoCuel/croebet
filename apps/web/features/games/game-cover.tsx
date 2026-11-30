import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function GameCover({ imageUrl, name, alt = `Capa de ${name}`, iconClassName, className }: { imageUrl: string | null; name: string; alt?: string; iconClassName?: string; className?: string }) {
  return <div className={cn("relative grid aspect-square place-items-center overflow-hidden rounded-panel bg-contrast/6", className)}>
    {imageUrl ? <Image src={imageUrl} unoptimized alt={alt} width={600} height={600} className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" /> : <ImageIcon className={cn("size-10 text-muted", iconClassName)} aria-hidden="true" />}
  </div>;
}
