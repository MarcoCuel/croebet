import type { SoloCardFace } from "@croebet/shared";

export const soloCardColors = {
  red: "bg-brand text-neutral-950",
  blue: "bg-secondary text-secondary-foreground",
  green: "bg-tertiary text-tertiary-foreground",
  yellow: "bg-quaternary text-quaternary-foreground",
} satisfies Record<NonNullable<SoloCardFace["color"]>, string>;

export function soloCardFile(card: SoloCardFace) {
  switch (card.kind) {
    case "number": return card.number === null ? undefined : `${card.number}.png`;
    case "skip": return "block.png";
    case "reverse": return "reverse.png";
    case "draw2": return "more2.png";
    case "draw4": return "more4.png";
    case "swap": return "change.png";
    case "rotate": return "rotate.png";
    case "wild": return "color.png";
    default: return undefined;
  }
}
