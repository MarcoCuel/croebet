import type { SoloCard } from "@croebet/shared";

export const soloCardColors = {
  red: "bg-brand text-neutral-950",
  blue: "bg-secondary text-secondary-foreground",
  green: "bg-tertiary text-tertiary-foreground",
  yellow: "bg-quaternary text-quaternary-foreground",
} satisfies Record<NonNullable<SoloCard["color"]>, string>;

export function soloCardFile(card: SoloCard) {
  switch (card.kind) {
    case "number":
      if (card.number === 9) return "9-art.png";
      return card.number === null ? undefined : `${card.number}.png`;
    case "skip": return "block-art.png";
    case "reverse": return "rotate.png";
    case "draw2": return "more2.png";
    case "draw4": return "more4-art.png";
    case "swap": return "change.png";
    case "wild": return "color-choice.png";
    default: return undefined;
  }
}
