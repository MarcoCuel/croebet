import type { SpyfallLocationCard } from "@croebet/shared";
import { cn } from "@/lib/utils";

export type LocationAppearance = Pick<SpyfallLocationCard, "name"> &
  Partial<Pick<SpyfallLocationCard, "imageUrl">>;

export function LocationArtwork({ imageUrl, discarded = false }: { imageUrl?: string | null; discarded?: boolean }) {
  if (!imageUrl) return null;
  return <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 bg-[#18181c]", discarded && "opacity-45 grayscale")}>
    <div className="absolute inset-y-0 right-0 w-1/2 bg-cover bg-[position:right_50%]" style={{ backgroundImage: `url("${imageUrl}")` }} />
    <div className="absolute inset-0 bg-linear-to-r from-[#18181c] from-22% via-[#18181c]/90 via-43% to-black/15" />
  </div>;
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
    aria-pressed={onToggle ? discarded : undefined}
    data-discarded={discarded || undefined}
    onClick={onToggle}
    className={cn(
      "relative isolate flex h-full min-h-15 w-full items-center overflow-hidden rounded-xl border border-transparent bg-background px-4 text-left",
      location.imageUrl && "bg-[#18181c] text-white",
      onToggle && "cursor-pointer transition-shadow hover:ring-1 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
      discarded && "border-contrast/10",
    )}>
    <LocationArtwork imageUrl={location.imageUrl} discarded={discarded} />
    <span className={cn("relative line-clamp-2 min-w-0 font-semibold wrap-anywhere", discarded && "opacity-45")}>
      {location.name}
    </span>
    {discarded && <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%),linear-gradient(to_bottom_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%)] opacity-45" />}
  </Tag>;
}
