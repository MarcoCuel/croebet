import { tradeRatio, RESOURCES, emptyResources, type GameView, type PlayerView, type Resource, type Resources } from "@croebet/shared/hexisland";

export type BotView = GameView & { viewer: PlayerView["id"] };

/** Pontos de probabilidade de um número (2/12 = 1 … 6/8 = 5). */
export const pips = (token: number | null) => (token ? 6 - Math.abs(7 - token) : 0);

export const meOf = (v: BotView): PlayerView => v.players.find((p) => p.id === v.viewer)!;
export const opponentsOf = (v: BotView): PlayerView[] => v.players.filter((p) => p.id !== v.viewer);
export const handSize = (r: Resources) => RESOURCES.reduce((n, k) => n + r[k], 0);

/** Produção esperada por rolagem (em pips) de cada recurso, de um jogador. Cidade vale o dobro. */
export function production(v: BotView, pid: string): Resources {
  const out = emptyResources();
  for (const [vid, b] of Object.entries(v.buildings)) {
    if (b.owner !== pid) continue;
    for (const hid of v.board.vertices[vid]!.hexes) {
      const h = v.board.hexes[hid]!;
      if (h.terrain !== "desert") out[h.terrain] += pips(h.token) * (b.kind === "city" ? 2 : 1);
    }
  }
  return out;
}

/** Pips de cada recurso nos hexágonos de um vértice. */
export function vertexPips(v: BotView, vid: string): Resources {
  const out = emptyResources();
  for (const hid of v.board.vertices[vid]!.hexes) {
    const h = v.board.hexes[hid]!;
    if (h.terrain !== "desert") out[h.terrain] += pips(h.token);
  }
  return out;
}

export const ratioOf = (v: BotView, pid: string, r: Resource, usePorts: boolean) => (usePorts ? tradeRatio(v, pid, r) : 4);

/**
 * Quantas estradas novas faltam para o jogador chegar a cada vértice (0-1 BFS).
 * Estradas próprias custam 0, livres custam 1, estradas rivais bloqueiam e não se passa por construção rival.
 * `extra` são vértices tratados como já alcançados (ex.: a ponta de uma estrada hipotética).
 */
export function netDistances(v: BotView, pid: string, extra: string[] = []): Map<string, number> {
  const { vertices, edges } = v.board;
  const dist = new Map<string, number>();
  const seeds = new Set<string>(extra);
  for (const [vid, b] of Object.entries(v.buildings)) if (b.owner === pid) seeds.add(vid);
  for (const [eid, o] of Object.entries(v.roads)) if (o === pid) for (const x of edges[eid]!.vertices) seeds.add(x);
  let level = [...seeds];
  for (const s of level) dist.set(s, 0);
  for (let d = 0; level.length > 0; d++) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i++) {
      const u = level[i]!;
      if (dist.get(u) !== d) continue; // entrada antiga: já foi alcançado mais perto
      const bu = v.buildings[u];
      if (bu && bu.owner !== pid && d > 0) continue; // não se passa por construção rival
      for (const eid of vertices[u]!.edges) {
        const owner = v.roads[eid];
        if (owner && owner !== pid) continue;
        const e = edges[eid]!;
        const w = e.vertices[0] === u ? e.vertices[1] : e.vertices[0];
        if (owner === pid) {
          if (!dist.has(w) || dist.get(w)! > d) { dist.set(w, d); level.push(w); }
        } else if (!dist.has(w)) {
          dist.set(w, d + 1);
          next.push(w);
        }
      }
    }
    level = next;
  }
  return dist;
}
