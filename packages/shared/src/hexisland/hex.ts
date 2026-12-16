/** Coordenadas axiais, hexágonos "pointy-top". */
export interface Hex {
  q: number;
  r: number;
}
export interface Point {
  x: number;
  y: number;
}

export const DIRS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const mod6 = (i: number) => ((i % 6) + 6) % 6;
export const hexKey = (h: Hex) => `${h.q},${h.r}`;
export const parseHexKey = (k: string): Hex => {
  const [q, r] = k.split(",").map(Number);
  return { q: q!, r: r! };
};
export const neighbor = (h: Hex, dir: number): Hex => {
  const d = DIRS[mod6(dir)]!;
  return { q: h.q + d.q, r: h.r + d.r };
};

/** Vértice i do hex h: ponto compartilhado por h e pelos vizinhos i e i+1. */
export const vertexKey = (h: Hex, i: number) =>
  [hexKey(h), hexKey(neighbor(h, i)), hexKey(neighbor(h, i + 1))].sort().join("|");

/** Aresta i do hex h: lado compartilhado com o vizinho i. */
export const edgeKey = (h: Hex, i: number) =>
  [hexKey(h), hexKey(neighbor(h, i))].sort().join("|");

export const hexToPoint = (h: Hex, size = 1): Point => ({
  x: size * Math.sqrt(3) * (h.q + h.r / 2),
  y: size * 1.5 * h.r,
});

/** Posição de um vértice/aresta = centroide dos hexes que o definem. */
export function keyToPoint(key: string, size = 1): Point {
  const pts = key.split("|").map((k) => hexToPoint(parseHexKey(k), size));
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
}
