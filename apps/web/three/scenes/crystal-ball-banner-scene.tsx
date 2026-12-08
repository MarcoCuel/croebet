
"use client";

import { SceneCanvas } from "@/three/canvas/scene-canvas";
import { CrystalBallModel } from "@/three/models/crystal-ball-model";
import { StudioLighting } from "@/three/lighting/studio-lighting";

export default function CrystalBallBannerScene() {
  return (
    <SceneCanvas
      camera={{
        position: [0, 0.25, 4.8],
        fov: 32,
      }}
      fallback={null}
    >
      <StudioLighting />

      <CrystalBallModel
        position={[0, -0.08, 0]}
        rotation={[0, 0, -Math.PI / 12]}
        color="#0878E8"
        baseColor="#292631"
        glassColor="#D5F8FF"
      />
    </SceneCanvas>
  );
}
