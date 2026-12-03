import type { SoloCard } from "@croebet/shared";

export function soloSvgFile(card: SoloCard) {
  switch (card.kind) {
    case "number": return card.number === null ? undefined : `${card.number}.svg`;
    case "skip": return "block.svg";
    case "reverse": return "rotate.svg";
    case "draw2": return "more2.svg";
    case "draw4": return "more4.svg";
    case "swap": return "change.svg";
    case "wild": return "COLOR.svg";
    default: return undefined;
  }
}

/** The input is a bundled public artwork from the fixed Solo asset mapping. */
export function prepareSoloSvg(source: string, prefix: string) {
  return source
    .replace(/\bfill="#666666"/gi, 'fill="var(--solo-card-color, #666666)"')
    .replace(/\bid="([^"]+)"/g, (_, id: string) => `id="${prefix}-${id}"`)
    .replace(/url\(#([^\s)]+)\)/g, (_, id: string) => `url(#${prefix}-${id})`)
    .replace(/\bhref="#([^"]+)"/g, (_, id: string) => `href="#${prefix}-${id}"`)
    .replace(/^<svg[^>]*>/, tag => tag.replace(/\s(?:width|height)="[^"]*"/g, "").replace("<svg", '<svg class="size-full" aria-hidden="true"'));
}
