
"use client";

import { memo } from "react";
import { Vector2, LatheGeometry, ExtrudeGeometry } from "three";
import type { ThreeElements } from "@react-three/fiber";
import { BrandMaterial } from "@/three/materials/brand-material";
import { createCroinEmblem } from "@/three/models/croin-emblem";

export const CROIN_RADIUS = 0.91;
export const CROIN_DIAMETER = CROIN_RADIUS * 2;
export const CROIN_THICKNESS = 0.34;

export const CROIN_BOUNDING_RADIUS = Math.hypot(
  CROIN_RADIUS,
  CROIN_THICKNESS / 2,
);

// Two immutable CPU geometries are reused across coins and scene remounts.
// The module owns them for its lifetime; each renderer owns its GPU buffers.
let geometry: { body: LatheGeometry; emblem: ExtrudeGeometry } | undefined;
function getGeometry() {
  if (!geometry) {
    const profile = [
      new Vector2(0, -0.105),
      new Vector2(0.64, -0.105),
      new Vector2(0.67, -0.11),
      new Vector2(0.69, -0.15),
      new Vector2(0.72, -0.17),
      new Vector2(0.85, -0.17),
      new Vector2(0.89, -0.155),
      new Vector2(CROIN_RADIUS, -0.12),
      new Vector2(CROIN_RADIUS, 0.12),
      new Vector2(0.89, 0.155),
      new Vector2(0.85, 0.17),
      new Vector2(0.72, 0.17),
      new Vector2(0.69, 0.15),
      new Vector2(0.67, 0.11),
      new Vector2(0.64, 0.105),
      new Vector2(0, 0.105),
    ];
    geometry = {
      body: new LatheGeometry(profile, 64),
      emblem: new ExtrudeGeometry(createCroinEmblem(), {
        depth: 0.012, bevelEnabled: true, bevelSize: 0.005,
        bevelThickness: 0.005, bevelSegments: 2, steps: 1, curveSegments: 32,
      }),
    };
  }
  return geometry;
}

/** Procedural Croin, shared by previews and decorative scenes. */
export const CroinModel = memo(function CroinModel(props: ThreeElements["group"]) {
  const geometry = getGeometry();
  return (
    <group {...props}>
      <mesh geometry={geometry.body} rotation={[Math.PI / 2, 0, 0]}>

        <BrandMaterial
          roughness={0.4}
          metalness={0.3}
        />
      </mesh>

      {[1, -1].map((side) => (
        <group
          key={side}
          rotation={[
            0,
            side === -1 ? Math.PI : 0,
            0,
          ]}
        >
          <mesh geometry={geometry.emblem} position={[0, 0, 0.105]}>

            <meshStandardMaterial
              roughness={0.4}
              metalness={0.1}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});
