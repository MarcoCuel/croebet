"use client";
import { type CSSProperties } from "react";
import { Coins, Gift, Layers, Route, Swords, Trophy } from "lucide-react";
import type { DevCard, Resource } from "@croebet/shared/hexisland";
import { classicSkin } from "./classic";
import type { Skin } from "./types";

export const useSkin = () => classicSkin;

const devCardIcons = { knight: Swords, victoryPoint: Trophy, roadBuilding: Route, yearOfPlenty: Gift, monopoly: Coins };

export function DevCardIcon({ card, className }: { card: DevCard | null; className?: string }) {
  const Icon = card ? devCardIcons[card] : Layers;
  return <Icon className={className} aria-hidden="true" />;
}

export function ResourceIcon({ resource, size = 20, className }: { resource: Resource; size?: number; className?: string }) {
  const skin = useSkin();
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}
      dangerouslySetInnerHTML={{ __html: skin.resources[resource].icon }}
    />
  );
}

export const pieceStyle = (fill: string, stroke: string): CSSProperties =>
  ({ "--p": fill, "--s": stroke }) as CSSProperties;

/** Posições dos pontos de um dado (grade 3x3). */
const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
function dieMarkup(n: number, skin: Skin, size = 56): string {
  const pips = (PIPS[n] ?? PIPS[1]!)
    .map((i) => `<circle cx="${25 + (i % 3) * 25}" cy="${25 + Math.floor(i / 3) * 25}" r="7.5" fill="${skin.dice.pip}"/>`)
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="${n}"><rect x="4" y="4" width="92" height="92" rx="18" fill="${skin.dice.face}" stroke="#b9b3a2" stroke-width="3"/>${pips}</svg>`;
}
export function Die({ value, size = 40 }: { value: number; size?: number }) {
  const skin = useSkin();
  return <span className="inline-block" role="img" aria-label={`dado ${value}`} dangerouslySetInnerHTML={{ __html: dieMarkup(value, skin, size) }} />;
}
