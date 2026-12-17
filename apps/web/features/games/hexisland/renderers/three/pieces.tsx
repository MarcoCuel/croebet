import { C, G, sailMaterial, std, tint } from "./kit";

export function House({ fill, stroke }: { fill: string; stroke: string }) {
  return (
    <group>
      <mesh geometry={G.box} material={std(fill, 0.6)} scale={[0.27, 0.19, 0.21]} castShadow dispose={null} />
      <mesh geometry={G.pyramid} material={std(stroke, 0.7)} position={[0, 0.19, 0]} scale={[0.4, 0.16, 0.32]} castShadow dispose={null} />
      <mesh geometry={G.box} material={std(tint(stroke, -0.3))} position={[0, 0, 0.106]} scale={[0.07, 0.1, 0.01]} dispose={null} />
    </group>
  );
}

export function City({ fill, stroke }: { fill: string; stroke: string }) {
  return (
    <group>
      <mesh geometry={G.box} material={std(fill, 0.6)} position={[-0.09, 0, 0]} scale={[0.36, 0.22, 0.26]} castShadow dispose={null} />
      <mesh geometry={G.pyramid} material={std(stroke, 0.7)} position={[-0.09, 0.22, 0]} scale={[0.52, 0.15, 0.38]} castShadow dispose={null} />
      <mesh geometry={G.box} material={std(tint(fill, 0.08), 0.6)} position={[0.12, 0, 0]} scale={[0.19, 0.46, 0.21]} castShadow dispose={null} />
      <mesh geometry={G.pyramid} material={std(stroke, 0.7)} position={[0.12, 0.46, 0]} scale={[0.3, 0.2, 0.3]} castShadow dispose={null} />
      <mesh geometry={G.box} material={std(tint(stroke, -0.3))} position={[0.12, 0.26, 0.106]} scale={[0.05, 0.07, 0.01]} dispose={null} />
    </group>
  );
}

/** Estrada: tábua com base mais escura, alinhada à aresta pelo giro em Y. */
export function Road({ length, fill, stroke }: { length: number; fill: string; stroke: string }) {
  return (
    <group>
      <mesh geometry={G.box} material={std(stroke, 0.7)} scale={[length, 0.045, 0.13]} receiveShadow castShadow dispose={null} />
      <mesh geometry={G.box} material={std(fill, 0.55)} position={[0, 0.045, 0]} scale={[length * 0.94, 0.045, 0.09]} castShadow dispose={null} />
    </group>
  );
}

export function Boat({ flag }: { flag: string }) {
  return (
    <group>
      <mesh geometry={G.box} material={std(C.wood)} position={[0, 0, 0]} scale={[0.4, 0.08, 0.15]} castShadow dispose={null} />
      <mesh geometry={G.box} material={std(C.woodDark)} position={[0.22, 0.02, 0]} scale={[0.08, 0.05, 0.1]} castShadow dispose={null} />
      <mesh geometry={G.cyl} material={std(C.woodDark)} position={[-0.02, 0.08, 0]} scale={[0.01, 0.42, 0.01]} dispose={null} />
      <mesh geometry={G.sail} material={sailMaterial} position={[-0.015, 0.12, 0]} castShadow dispose={null} />
      <mesh geometry={G.box} material={std(flag)} position={[-0.03, 0.46, 0]} scale={[0.1, 0.05, 0.012]} dispose={null} />
    </group>
  );
}
