import dynamic from "next/dynamic";
import { MapPin } from "lucide-react";
import type { SpyfallLocationCard } from "@croebet/shared";
import { cn } from "@/lib/utils";

const LucideIcon = dynamic(() => import("@/components/ui/lucide-icon"));

export type LocationAppearance = Pick<SpyfallLocationCard, "name"> &
  Partial<Pick<SpyfallLocationCard, "category" | "icon" | "imageUrl">>;

export function LocationArtwork({ imageUrl, discarded = false }: { imageUrl?: string | null; discarded?: boolean }) {
  if (!imageUrl) return null;
  return <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 bg-[#18181c]", discarded && "opacity-45 grayscale")}>
    <div className="absolute inset-y-0 right-0 w-3/4 bg-cover bg-[position:right_55%]" style={{ backgroundImage: `url("${imageUrl}")` }} />
    <div className="absolute inset-0 bg-linear-to-r from-[#18181c] from-22% via-[#18181c]/90 via-43% to-black/15" />
  </div>;
}

export function LocationIcon({ icon, className }: { icon?: SpyfallLocationCard["icon"]; className?: string }) {
  return icon ? <LucideIcon name={icon} className={className} /> : <MapPin aria-hidden="true" className={className} />;
}

export function LocationCard({ location, discarded = false, onToggle }: {
  location: LocationAppearance;
  discarded?: boolean;
  onToggle?: () => void;
}) {
  const Tag = onToggle ? "button" : "div";
  return <Tag
    type={onToggle ? "button" : undefined}
    title={location.name}
    aria-label={onToggle ? location.name : undefined}
    aria-description={onToggle ? location.category : undefined}
    aria-pressed={onToggle ? discarded : undefined}
    data-discarded={discarded || undefined}
    onClick={onToggle}
    className={cn(
      "relative isolate flex h-full min-h-[clamp(3.75rem,10dvh,5.5rem)] w-full items-center overflow-hidden rounded-xl border border-transparent bg-background px-2 text-left",
      location.imageUrl && "bg-[#18181c] text-white",
      onToggle && "cursor-pointer transition-shadow hover:ring-1 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
      discarded && "border-contrast/10",
    )}>
    <LocationArtwork imageUrl={location.imageUrl} discarded={discarded} />
    <div className={cn("relative flex min-w-0 items-center gap-2", discarded && "opacity-45 grayscale")}>
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-brand/12 text-brand @3xl:size-10",
        location.imageUrl && "bg-white/10 text-white")}>
        <LocationIcon icon={location.icon} className="size-4 @3xl:size-5" />
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="line-clamp-2 text-sm leading-tight font-semibold wrap-anywhere">{location.name}</span>
        {location.category && <span className={cn("truncate text-xs leading-tight italic", location.imageUrl ? "text-white/75" : "text-muted")}>{location.category}</span>}
      </span>
    </div>
    {discarded && <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%),linear-gradient(to_bottom_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%)] opacity-45" />}
  </Tag>;
}
