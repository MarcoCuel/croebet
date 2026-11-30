import Image from "next/image";
import { dreamAlt } from "./art";

export function DixitCard({ index }: { index: number }) {
  return <Image
    src={`/games/dixit/${index}.webp`}
    width={240}
    height={320}
    sizes="(max-width: 640px) 30vw, 160px"
    unoptimized
    alt={dreamAlt(index)}
    className="aspect-[3/4] w-full rounded-lg object-cover"
  />;
}
