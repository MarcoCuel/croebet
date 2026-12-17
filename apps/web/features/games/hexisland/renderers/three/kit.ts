import * as THREE from "three";
import { BOARD_R } from "./layout";

/** Materiais e geometrias unitárias compartilhados: centenas de peças, poucos recursos de GPU. */
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function std(color: string, roughness = 0.78, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness, metalness }); mats.set(key, m); }
  return m;
}
/** Clareia/escurece uma cor (#rrggbb) misturando com branco/preto. */
export function tint(color: string, amount: number): string {
  const c = new THREE.Color(color);
  c.lerp(new THREE.Color(amount >= 0 ? "#ffffff" : "#000000"), Math.abs(amount));
  return `#${c.getHexString()}`;
}

/** Todas com tamanho 1: use `scale` para dimensionar. O cilindro/cone têm base em y=0 (centro em 0.5). */
export const G = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0),
  cone: new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
  cone5: new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0),
  pyramid: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),
  box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  sphere: new THREE.SphereGeometry(1, 14, 10),
  /** Hexágono de raio 1 com vértices apontando para ±Z (casa com o layout dos hexágonos do jogo). */
  hex: new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0),
  /** Peão do ladrão (torneado). Altura ≈ 0,5. */
  pawn: new THREE.LatheGeometry(
    [[0, 0], [0.13, 0], [0.13, 0.03], [0.085, 0.09], [0.06, 0.2], [0.095, 0.24], [0.1, 0.3], [0.07, 0.36], [0.06, 0.4], [0.075, 0.43], [0.05, 0.5], [0, 0.51]]
      .map(([x, y]) => new THREE.Vector2(x, y)), 18),
  /** Vela triangular, no plano XY. */
  sail: new THREE.ShapeGeometry(new THREE.Shape().moveTo(0, 0).lineTo(0.2, 0).lineTo(0, 0.34).closePath()),
};

/** Anel hexagonal (a moldura de madeira), altura unitária. O hexágono aponta para ±X, como o tabuleiro. */
function hexRing(outer: number, inner: number): THREE.ExtrudeGeometry {
  const pts = (r: number) => Array.from({ length: 6 }, (_, k) => new THREE.Vector2(r * Math.cos((k * Math.PI) / 3), r * Math.sin((k * Math.PI) / 3)));
  const shape = new THREE.Shape(pts(outer));
  shape.holes.push(new THREE.Path(pts(inner).reverse()));
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2);
}
/** Contorno de um hexágono de ladrilho (vértices em ±Z), altura unitária. */
export const tileRing = (() => {
  const pts = (r: number) => Array.from({ length: 6 }, (_, k) => new THREE.Vector2(r * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), r * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)));
  const shape = new THREE.Shape(pts(0.96));
  shape.holes.push(new THREE.Path(pts(0.86).reverse()));
  return new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2);
})();
export const FRAME_OUT = BOARD_R + 0.5;
export const frameRing = hexRing(FRAME_OUT, BOARD_R);
export const sailMaterial = new THREE.MeshStandardMaterial({ color: "#f4efe0", roughness: 0.9, side: THREE.DoubleSide });

export const C = {
  trunk: "#6b4423", pineA: "#2d6a3a", pineB: "#3f8a45",
  brickA: "#b9552e", brickB: "#cf6d46",
  wool: "#f6f3ea", dark: "#34312d",
  stalk: "#b8942a", grain: "#ecbd2f",
  rock: "#8b919b", rockDark: "#6c7480", snow: "#f6f8fa",
  cactus: "#5a8f4a", sand: "#e0c06e",
  wood: "#8a5a2b", woodDark: "#5e3b1b",
};
