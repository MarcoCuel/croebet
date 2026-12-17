import { C, G, std } from "./kit";

type P = { x: number; z: number; s?: number; r?: number };
const at = ({ x, z, r = 0 }: P): { position: [number, number, number]; rotation: [number, number, number] } =>
  ({ position: [x, 0, z], rotation: [0, r, 0] });

function Pine(p: P) {
  const s = p.s ?? 1;
  return (
    <group {...at(p)} scale={s}>
      <mesh geometry={G.cyl} material={std(C.trunk)} scale={[0.028, 0.1, 0.028]} castShadow dispose={null} />
      <mesh geometry={G.cone} material={std(C.pineA)} position={[0, 0.08, 0]} scale={[0.16, 0.3, 0.16]} castShadow dispose={null} />
      <mesh geometry={G.cone} material={std(C.pineB)} position={[0, 0.24, 0]} scale={[0.12, 0.26, 0.12]} castShadow dispose={null} />
    </group>
  );
}

function BrickStack(p: P) {
  const s = p.s ?? 1;
  const b = (x: number, y: number, c: string) => (
    <mesh key={`${x}${y}`} geometry={G.box} material={std(c, 0.9)} position={[x, y, 0]} scale={[0.15, 0.055, 0.075]} castShadow dispose={null} />
  );
  return (
    <group {...at(p)} scale={s}>
      {b(-0.085, 0, C.brickA)}{b(0.085, 0, C.brickB)}{b(0, 0.058, C.brickB)}{b(-0.085, 0.116, C.brickA)}{b(0.085, 0.116, C.brickB)}
    </group>
  );
}

function Sheep(p: P) {
  const s = p.s ?? 1;
  return (
    <group {...at(p)} scale={s}>
      {[[-0.05, -0.03], [0.05, -0.03], [-0.05, 0.03], [0.05, 0.03]].map(([x, z], i) => (
        <mesh key={i} geometry={G.cyl} material={std(C.dark)} position={[x!, 0, z!]} scale={[0.013, 0.07, 0.013]} dispose={null} />
      ))}
      <mesh geometry={G.sphere} material={std(C.wool, 0.95)} position={[0, 0.115, 0]} scale={[0.115, 0.085, 0.085]} castShadow dispose={null} />
      <mesh geometry={G.sphere} material={std(C.dark)} position={[-0.125, 0.14, 0]} scale={[0.05, 0.05, 0.045]} castShadow dispose={null} />
    </group>
  );
}

function Wheat(p: P) {
  const s = p.s ?? 1;
  const stalks: [number, number, number][] = [[-0.08, 0.02, 0.1], [0, -0.04, 0], [0.08, 0.03, -0.12], [-0.04, 0.09, 0.06], [0.05, -0.1, -0.05]];
  return (
    <group {...at(p)} scale={s}>
      {stalks.map(([x, z, tilt], i) => (
        <group key={i} position={[x, 0, z]} rotation={[0, 0, tilt]}>
          <mesh geometry={G.cyl} material={std(C.stalk)} scale={[0.008, 0.26, 0.008]} dispose={null} />
          <mesh geometry={G.sphere} material={std(C.grain, 0.6)} position={[0, 0.29, 0]} scale={[0.03, 0.075, 0.03]} castShadow dispose={null} />
        </group>
      ))}
    </group>
  );
}

function Peak(p: P) {
  const s = p.s ?? 1;
  return (
    <group {...at(p)} scale={s}>
      <mesh geometry={G.cone5} material={std(C.rock, 0.95)} scale={[0.22, 0.46, 0.22]} castShadow dispose={null} />
      <mesh geometry={G.cone5} material={std(C.snow, 0.8)} position={[0, 0.3, 0]} scale={[0.093, 0.16, 0.093]} castShadow dispose={null} />
    </group>
  );
}

function Cactus(p: P) {
  const s = p.s ?? 1;
  return (
    <group {...at(p)} scale={s}>
      <mesh geometry={G.cyl} material={std(C.cactus)} scale={[0.04, 0.3, 0.04]} castShadow dispose={null} />
      <mesh geometry={G.cyl} material={std(C.cactus)} position={[-0.07, 0.13, 0]} scale={[0.026, 0.1, 0.026]} castShadow dispose={null} />
      <mesh geometry={G.cyl} material={std(C.cactus)} position={[0.065, 0.17, 0]} scale={[0.026, 0.09, 0.026]} castShadow dispose={null} />
    </group>
  );
}

/** Lugares onde os adereços ficam (x, z, escala, giro): longe do centro, onde está a ficha. */
const SPOTS: Record<string, [number, number, number, number][]> = {
  wood: [[-0.55, -0.08, 0.95, 0], [0.52, -0.18, 0.9, 1], [-0.12, -0.58, 0.8, 2], [0.42, 0.5, 0.85, 3], [-0.42, 0.46, 0.8, 4]],
  brick: [[-0.5, 0.12, 1, 0], [0.5, -0.2, 1, 0.4], [-0.1, -0.58, 0.9, 0.2], [0.38, 0.52, 0.95, 0.7]],
  sheep: [[-0.5, 0.15, 1, 0.3], [0.5, -0.2, 1, 3.4], [0.2, 0.58, 0.95, 5.1], [-0.25, -0.55, 0.9, 1.4]],
  wheat: [[-0.55, -0.05, 1, 0], [0.55, -0.1, 1, 1], [-0.05, 0.58, 1, 2], [0.2, -0.6, 0.9, 3]],
  ore: [[-0.52, 0.18, 1, 0], [0.5, -0.1, 1.2, 1], [0.05, -0.58, 0.78, 2], [0.42, 0.52, 0.72, 3]],
};

export function TerrainProps({ terrain }: { terrain: string }) {
  if (terrain === "desert") {
    return (
      <group>
        <mesh geometry={G.sphere} material={std(C.sand, 0.95)} position={[0.15, 0, 0.25]} scale={[0.55, 0.07, 0.3]} receiveShadow dispose={null} />
        <mesh geometry={G.sphere} material={std("#d6b45e", 0.95)} position={[-0.3, 0, -0.25]} scale={[0.4, 0.06, 0.22]} receiveShadow dispose={null} />
        <Cactus x={-0.46} z={-0.3} s={1} />
        <Cactus x={0.5} z={0.42} s={0.7} />
      </group>
    );
  }
  const spots = SPOTS[terrain] ?? [];
  const Item = terrain === "wood" ? Pine : terrain === "brick" ? BrickStack : terrain === "sheep" ? Sheep : terrain === "wheat" ? Wheat : Peak;
  return <group>{spots.map(([x, z, s, r], i) => <Item key={i} x={x} z={z} s={s} r={r} />)}</group>;
}
