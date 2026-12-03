import Image from "next/image";
import { cn } from "@/lib/utils";
import { soloCardLabel, soloNames, type SoloCard as Card } from "@croebet/shared";
import { CardFaces } from "../table-2d/components";
import { soloSymbols } from "./artwork";
import { soloCardColors, soloCardFile } from "./solo-card-art";

function SoloFront({ card }: { card: Card }) {
  const file = soloCardFile(card);
  const colors = card.color ? soloCardColors[card.color] : "bg-neutral-800 text-white";
  return <span aria-hidden="true" className={cn("absolute inset-0 grid content-center justify-items-center gap-1 text-center font-semibold", colors)}>
    {file ? <Image src={`/games/solo/${file}`} data-solo-art={file} alt="" draggable={false} fill unoptimized loading="eager" className="object-contain" /> : <>
      <span className="text-[clamp(1rem,7cqi,2.4rem)] leading-none">{card.number ?? soloSymbols[card.kind]}</span>
      <span className="hidden text-[0.55rem] leading-tight @[26rem]/table-2d:block">{soloNames[card.kind]}</span>
    </>}
  </span>;
}

export function SoloCardFaces({ card }: { card?: Card }) {
  return <CardFaces front={card && <SoloFront card={card} />}
    back={<Image src="/games/solo/card.png" alt="" draggable={false} fill unoptimized loading="eager" className="object-contain" />}
    className="border border-contrast/10" />;
}

export function soloTableCardLabel(card?: Card) {
  return card ? soloCardLabel(card) : "Carta oculta";
}
