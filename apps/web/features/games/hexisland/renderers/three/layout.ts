import { hexToPoint, type Board, type Port } from "@croebet/shared/hexisland";

/** Unidades: o hexágono tem raio 1. O plano do tabuleiro é XZ (o eixo Y é a altura). */
export const WATER_Y = 0.3;
export const TILE_H = 0.26;
export const TILE_TOP = WATER_Y + TILE_H;
export const BOARD_R = 5.9; // mínimo que contém todos os barcos em qualquer sorteio (medido em 400 tabuleiros)
export const FOV = 38;
export const HOME_POLAR = 0.92; // rad a partir da vertical

export interface XZ { x: number; z: number }

/** Menor circunraio R de um hexágono (apontando para ±X) que contém o ponto (x, z). */
export const hexNorm = (x: number, z: number) => Math.max(Math.abs(z) / 0.8660254, Math.abs(x) + Math.abs(z) * 0.5773503);

export const hexWorld = (h: { q: number; r: number }): XZ => {
  const p = hexToPoint(h, 1);
  return { x: p.x, z: p.y };
};
export const vertexWorld = (b: Board, id: string): XZ => {
  const p = b.vertices[id]!.point;
  return { x: p.x, z: p.y };
};

/** Aresta: ponto médio, comprimento e giro em Y para alinhar uma peça comprida (eixo X) com ela. */
export function edgeWorld(b: Board, id: string) {
  const e = b.edges[id]!;
  const a = vertexWorld(b, e.vertices[0]);
  const c = vertexWorld(b, e.vertices[1]);
  const dx = c.x - a.x, dz = c.z - a.z;
  return { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, length: Math.hypot(dx, dz), angle: -Math.atan2(dz, dx), a, b: c };
}

/** Porto: boia com o selo, barco mais ao largo e dois píeres até os vértices da costa. */
export function portWorld(b: Board, p: Port) {
  const e = b.edges[p.edge]!;
  const land = hexWorld(b.hexes[e.hexes[0]!]!);
  const mid: XZ = { x: e.point.x, z: e.point.y };
  const len = Math.hypot(mid.x - land.x, mid.z - land.z) || 1;
  const ux = (mid.x - land.x) / len, uz = (mid.z - land.z) / len;
  // O barco fica ao lado do selo; escolhe-se o lado que deixa a moldura mais justa.
  const side = (s: number): XZ => ({ x: mid.x + ux * 1.0 - uz * 0.62 * s, z: mid.z + uz * 1.0 + ux * 0.62 * s });
  const boat = hexNorm(side(1).x, side(1).z) <= hexNorm(side(-1).x, side(-1).z) ? side(1) : side(-1);
  return {
    badge: { x: mid.x + ux * 0.8, z: mid.z + uz * 0.8 },
    boat,
    boatYaw: -Math.atan2(ux, -uz) + Math.PI / 2,
    piers: [vertexWorld(b, p.vertices[0]), vertexWorld(b, p.vertices[1])] as [XZ, XZ],
  };
}

/** Onde o ladrão fica em pé dentro de um hexágono (ao lado da ficha, que continua legível). */
export const robberSpot = (h: { q: number; r: number }) => {
  const c = hexWorld(h);
  return { x: c.x - 0.4, y: TILE_TOP, z: c.z + 0.16 };
};

/** Distância da câmera que enquadra o tabuleiro inteiro para a proporção da área. */
export function fitDistance(aspect: number): number {
  const t = Math.tan((FOV * Math.PI) / 360);
  const horizontal = (BOARD_R * 1.2) / (t * Math.max(aspect, 0.2));
  const vertical = ((BOARD_R * 0.95) / t) * 0.78;
  return Math.max(horizontal, vertical);
}
export const cameraHome = (distance: number): [number, number, number] =>
  [0, distance * Math.cos(HOME_POLAR), distance * Math.sin(HOME_POLAR)];
