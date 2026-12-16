import type { Edge, Resource } from "./board.js";
import { PIECE_LIMITS, type BoardState } from "./model.js";

export function tradeRatio(s: Pick<BoardState, "board" | "buildings">, pid: string, give: Resource): number {
  let ratio = 4;
  for (const [vid, b] of Object.entries(s.buildings)) {
    if (b.owner !== pid) continue;
    const port = s.board.vertices[vid]?.port;
    if (!port) continue;
    if (port === "any") ratio = Math.min(ratio, 3);
    else if (port === give) ratio = Math.min(ratio, 2);
  }
  return ratio;
}

export function roadConnects(s: BoardState, pid: string, e: Edge): boolean {
  return e.vertices.some((v) => {
    const b = s.buildings[v];
    if (b) return b.owner === pid;
    return s.board.vertices[v]!.edges.some((oe) => s.roads[oe] === pid);
  });
}

export const countRoads = (state: Pick<BoardState, "roads">, player: string) =>
  Object.values(state.roads).filter(owner => owner === player).length;

/** Arestas onde o jogador pode construir uma estrada agora (ignora custo). */
export function legalRoadEdges(s: BoardState, pid: string): string[] {
  if (countRoads(s, pid) >= PIECE_LIMITS.road) return [];
  return Object.values(s.board.edges)
    .filter((e) => !s.roads[e.id] && roadConnects(s, pid, e))
    .map((e) => e.id);
}

export function legalSettlementVertices(s: BoardState, pid: string, setup = false): string[] {
  return Object.values(s.board.vertices)
    .filter(
      (v) =>
        !s.buildings[v.id] &&
        !v.neighbors.some((n) => s.buildings[n]) &&
        (setup || v.edges.some((e) => s.roads[e] === pid)),
    )
    .map((v) => v.id);
}

/** Povoados de `pid` que podem virar cidade. */
export function legalCityVertices(s: Pick<BoardState, "buildings">, pid: string): string[] {
  return Object.entries(s.buildings)
    .filter(([, b]) => b.owner === pid && b.kind === "settlement")
    .map(([v]) => v);
}

/** Arestas livres ao redor de um vértice (a estrada da preparação). */
export function legalSetupRoadEdges(s: BoardState, vertexId: string): string[] {
  return (s.board.vertices[vertexId]?.edges ?? []).filter((e) => !s.roads[e]);
}
