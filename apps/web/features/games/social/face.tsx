import { ImageOff } from "lucide-react";

export function DixitCard({ index }: { index: number }) {
  return (
    <span role="img" aria-label={`Carta ${index + 1} — ilustração indisponível`}
      className="grid aspect-[3/4] w-full place-items-center rounded-lg bg-contrast/6 text-muted">
      <ImageOff className="size-6" aria-hidden="true" />
    </span>
  );
}
