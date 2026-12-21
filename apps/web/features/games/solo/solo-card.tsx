import Image from "next/image";
import { cn } from "@/lib/utils";
import { soloCardLabel, soloNames, type SoloCardFace, type SoloView } from "@croebet/shared";
import { CardFaces, GameCard } from "../table-2d/components";
import { soloSymbols } from "./artwork";
import { soloCardColors, soloCardFile } from "./solo-card-art";

type ReverseDirection = { reverseDirection?: SoloView["direction"] };

function SoloFront({ card, reverseDirection }: { card: SoloCardFace } & ReverseDirection) {
  const file = soloCardFile(card, reverseDirection);
  const colors = card.color ? soloCardColors[card.color] : "bg-neutral-800 text-white";
  return <span aria-hidden="true" className={cn("absolute inset-0 grid content-center justify-items-center gap-1 rounded-[inherit] text-center font-semibold", colors)}>
    {file ? <Image src={`/games/solo/${file}`} data-solo-art={file} alt="" draggable={false} fill unoptimized loading="eager" className="object-contain" /> : <>
      <span className="text-[clamp(1rem,7cqi,2.4rem)] leading-none">{card.number ?? soloSymbols[card.kind]}</span>
      <span className="hidden text-[0.55rem] leading-tight @[26rem]/table-2d:block">{soloNames[card.kind]}</span>
    </>}
    <span data-solo-border className="pointer-events-none absolute inset-0 z-1 rounded-[inherit] inset-shadow-[0_0_0_0.25rem] inset-shadow-white" />
  </span>;
}

export function SoloCardPreview({ card, reverseDirection }: { card: SoloCardFace } & ReverseDirection) {
  const label = soloCardLabel(card);
  return <GameCard label={label} title={label} className="border border-contrast/6">
    <SoloFront card={card} reverseDirection={reverseDirection} />
  </GameCard>;
}

export function SoloCardFaces({ card, reverseDirection }: { card?: SoloCardFace } & ReverseDirection) {
  return <CardFaces front={card && <SoloFront card={card} reverseDirection={reverseDirection} />}
    back={<Image src="/games/solo/card.png" alt="" draggable={false} fill unoptimized loading="eager" className="object-cover" />}
    className="border border-contrast/6" />;
}

export function soloTableCardLabel(card?: SoloCardFace) {
  return card ? soloCardLabel(card) : "Carta oculta";
}
