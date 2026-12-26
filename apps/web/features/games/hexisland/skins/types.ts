import type { DevCard, Resource, Terrain } from "@croebet/shared/hexisland";

/**
 * Uma skin é só dado (cores + strings SVG): pode vir de um pacote, do banco ou de um CDN.
 * Convenções de coordenadas:
 *  - terrain.image: URL opcional da arte, recortada pelo hexágono no 2D;
 *  - resources.icon: viewBox "0 0 24 24";
 *  - pieces.*: viewBox "-12 -12 24 24", base em y=+8, cores via var(--p) (preenchimento) e var(--s) (contorno).
 * ATENÇÃO: as strings entram no DOM via innerHTML. Skins de terceiros precisam ser sanitizadas (DOMPurify).
 */
export interface Skin {
  id: string;
  name: string;
  ocean: { top: string; bottom: string; frame: string };
  terrain: Record<Terrain, { label: string; base: string; shade: string; image?: string }>;
  resources: Record<Resource, { label: string; color: string; icon: string }>;
  devCards: Record<DevCard, { label: string; hint: string }>;
  playerColors: { name: string; fill: string; stroke: string }[];
  pieces: { settlement: string; city: string; robber: string };
  token: { fill: string; stroke: string; text: string; hotText: string };
  dice: { face: string; pip: string };
}
