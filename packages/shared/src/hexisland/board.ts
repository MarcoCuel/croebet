import { createRng, type Rng } from "./rng.js";
import {
  DIRS, type Hex, type Point, edgeKey, hexKey, keyToPoint, neighbor, vertexKey,
} from "./hex.js";

export type Resource = "wood" | "brick" | "sheep" | "wheat" | "ore";
export type Terrain = Resource | "desert";
export type PortType = Resource | "any";

export interface HexTile {
  id: string;
  q: number;
  r: number;
  terrain: Terrain;
  /** Número de produção (2–12); null no deserto. */
  token: number | null;
}
export interface Vertex {
  id: string;
  hexes: string[];
  edges: string[];
  neighbors: string[];
  port: PortType | null;
  point: Point;
}
export interface Edge {
  id: string;
  vertices: [string, string];
  hexes: string[];
  point: Point;
}
export interface Port {
  type: PortType;
  edge: string;
  vertices: [string, string];
}
export interface Board {
  seed: number;
  hexes: Record<string, HexTile>;
  vertices: Record<string, Vertex>;
  edges: Record<string, Edge>;
  ports: Port[];
  robberHex: string;
}

const TERRAINS: Terrain[] = [
  ...Array<Terrain>(4).fill("wood"),
  ...Array<Terrain>(4).fill("sheep"),
  ...Array<Terrain>(4).fill("wheat"),
  ...Array<Terrain>(3).fill("brick"),
  ...Array<Terrain>(3).fill("ore"),
  "desert",
];
const TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
const PORT_TYPES: PortType[] = [
  "any", "any", "any", "any", "wood", "brick", "sheep", "wheat", "ore",
];
/** Distância (em arestas costeiras) entre portos consecutivos: 3+3+4 ×3 = 30. */
const PORT_GAPS = [3, 3, 4, 3, 3, 4, 3, 3, 4];

const isHot = (t: number | null) => t === 6 || t === 8;

function landHexes(radius = 2): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++)
    for (let r = -radius; r <= radius; r++)
      if (Math.abs(q + r) <= radius) out.push({ q, r });
  return out;
}

function assignTerrainAndTokens(coords: Hex[], rng: Rng): HexTile[] {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const terrains = rng.shuffle(TERRAINS);
    const tokens = rng.shuffle(TOKENS);
    let t = 0;
    const tiles = coords.map((c, i) => {
      const terrain = terrains[i]!;
      return {
        id: hexKey(c), q: c.q, r: c.r, terrain,
        token: terrain === "desert" ? null : tokens[t++]!,
      } satisfies HexTile;
    });
    const byId = new Map(tiles.map((x) => [x.id, x]));
    const ok = tiles.every(
      (x) =>
        !isHot(x.token) ||
        DIRS.every((_, d) => !isHot(byId.get(hexKey(neighbor(x, d)))?.token ?? null)),
    );
    if (ok) return tiles;
  }
  throw new Error("Não foi possível gerar um tabuleiro válido");
}

export function generateBoard(seed: number): Board {
  const rng = createRng(seed);
  const coords = landHexes();
  const tiles = assignTerrainAndTokens(coords, rng);
  const hexes = Object.fromEntries(tiles.map((t) => [t.id, t]));

  const vertices: Record<string, Vertex> = {};
  const edges: Record<string, Edge> = {};

  for (const c of coords) {
    const id = hexKey(c);
    for (let i = 0; i < 6; i++) {
      const vid = vertexKey(c, i);
      const v = (vertices[vid] ??= {
        id: vid, hexes: [], edges: [], neighbors: [], port: null,
        point: keyToPoint(vid),
      });
      if (!v.hexes.includes(id)) v.hexes.push(id);

      const eid = edgeKey(c, i);
      const e = (edges[eid] ??= {
        id: eid,
        vertices: [vertexKey(c, i - 1), vertexKey(c, i)],
        hexes: [], point: keyToPoint(eid),
      });
      if (!e.hexes.includes(id)) e.hexes.push(id);
    }
  }
  for (const e of Object.values(edges)) {
    const [a, b] = e.vertices;
    vertices[a]!.edges.push(e.id);
    vertices[b]!.edges.push(e.id);
    vertices[a]!.neighbors.push(b);
    vertices[b]!.neighbors.push(a);
  }

  // Portos: arestas costeiras ordenadas pelo ângulo ao redor do centro.
  const coastal = Object.values(edges)
    .filter((e) => e.hexes.length === 1)
    .sort(
      (a, b) =>
        Math.atan2(a.point.y, a.point.x) - Math.atan2(b.point.y, b.point.x),
    );
  const types = rng.shuffle(PORT_TYPES);
  const ports: Port[] = [];
  let idx = rng.int(coastal.length);
  PORT_TYPES.forEach((_, i) => {
    const e = coastal[idx % coastal.length]!;
    ports.push({ type: types[i]!, edge: e.id, vertices: e.vertices });
    for (const vid of e.vertices) vertices[vid]!.port = types[i]!;
    idx += PORT_GAPS[i]!;
  });

  const desert = tiles.find((t) => t.terrain === "desert")!;
  return { seed, hexes, vertices, edges, ports, robberHex: desert.id };
}
