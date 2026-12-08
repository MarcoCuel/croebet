
"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, Sphere, Vector3, type Group } from "three";
import { SceneCanvas } from "@/three/canvas/scene-canvas";
import { CroinModel } from "@/three/models/croin-model";
import { StudioLighting } from "@/three/lighting/studio-lighting";

const TAU = Math.PI * 2;

const COIN_SIZE = 0.5;
const FALL_DURATION = 5;
const COIN_COUNT = 8;

const COINS = [
  {
    size: 1.2,
    tiltX: 0.25,
    tiltZ: -0.25,
    angle: 0.4,
    spinDuration: 6,
    direction: 1,
    pace: 0.012,
  },
  {
    size: 1,
    tiltX: -0.2,
    tiltZ: 0.35,
    angle: 1.2,
    spinDuration: 7,
    direction: -1,
    pace: 0.008,
  },
  {
    size: 1.1,
    tiltX: 0.35,
    tiltZ: -0.15,
    angle: 2.4,
    spinDuration: 5.5,
    direction: 1,
    pace: 0.01,
  },
  {
    size: 1.3,
    tiltX: -0.25,
    tiltZ: 0.25,
    angle: 0.8,
    spinDuration: 6.5,
    direction: -1,
    pace: 0.006,
  },
  {
    size: 1.2,
    tiltX: 0.15,
    tiltZ: -0.3,
    angle: 1.8,
    spinDuration: 7.5,
    direction: 1,
    pace: 0.012,
  },
  {
    size: 1,
    tiltX: -0.3,
    tiltZ: 0.2,
    angle: 2.8,
    spinDuration: 6,
    direction: -1,
    pace: 0.009,
  },
] as const;

type ModelBounds = {
  center: Vector3;
  diameter: number;
  radius: number;
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = matchMedia(
      "(prefers-reduced-motion: reduce)",
    );

    const update = () => setReduced(query.matches);

    update();
    query.addEventListener("change", update);

    return () =>
      query.removeEventListener("change", update);
  }, []);

  return reduced;
}

function FallingCroins() {
  const coins = useRef<(Group | null)[]>([]);
  const bounds = useRef<ModelBounds | null>(null);
  const elapsed = useRef(0);
  const onScreen = useRef(true);

  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen.current =
          entry?.isIntersecting ?? false;

        if (onScreen.current) invalidate();
      },
      { threshold: 0.01 },
    );

    observer.observe(canvas);

    return () => observer.disconnect();
  }, [canvas, invalidate]);

  useEffect(() => {
    invalidate();
  }, [reduced, invalidate]);

  useFrame((state, delta) => {
    if (!onScreen.current) return;

    // Mede o tamanho original da moeda.
    if (!bounds.current) {
      const first = coins.current[0];

      if (!first) return;

      const box = new Box3().setFromObject(first, true);

      if (box.isEmpty()) {
        invalidate();
        return;
      }

      const size = box.getSize(new Vector3());
      const sphere = box.getBoundingSphere(new Sphere());

      const diameter = Math.max(size.x, size.y, size.z);

      if (diameter <= 0) return;

      bounds.current = {
        center: sphere.center.clone(),
        diameter,
        radius: sphere.radius,
      };
    }

    if (!reduced) {
      elapsed.current += Math.min(delta, 0.1);
    }

    const time = reduced ? 0 : elapsed.current;
    const { width, height } = state.viewport;

    if (width <= 0 || height <= 0) return;

    const model = bounds.current;

    // Adapta a quantidade de faixas ao formato do banner.
    const lanes =
      width / height >= 2.2
        ? [0.14, 0.38, 0.62, 0.86]
        : [0.16, 0.50, 0.84];

    const activeCount = lanes.length * 2;

    const laneGap = (lanes[1] - lanes[0]) * width;

    const boundsRatio =
      (model.radius * 2) / model.diameter;

    const maxSize = 1.08;

    const diameter = Math.min(
      height * COIN_SIZE,
      (laneGap * 0.98) / (boundsRatio * maxSize),
    );

    const maxRadius =
      (diameter * maxSize * boundsRatio) / 2;

    // Garante que a moeda desapareça completamente
    // antes de retornar pelo topo.
    const travel =
      height + maxRadius * 2 + height * 0.12;

      coins.current.forEach((coin, index) => {
        if (!coin) return;

        coin.visible = index < activeCount;

        if (!coin.visible) return;

        const config = COINS[index % COINS.length];
        const lane = index % lanes.length;

        const phase = index / activeCount;
        const cycle = time / FALL_DURATION + phase;

        const progress =
          (cycle + Math.sin(cycle * TAU) * config.pace) % 1;

        const x = (lanes[lane] - 0.5) * width;
        const y = travel * (0.5 - progress);

        coin.position.set(x, y, 0);

        const spin =
          (time / config.spinDuration) *
          TAU *
          config.direction;

        coin.rotation.set(
          config.tiltX,
          config.angle + spin,
          config.tiltZ,
          "ZXY",
        );

        coin.scale.setScalar(
          (diameter * config.size) / model.diameter,
        );

        const inner = coin.children[0];

        if (inner) {
          inner.position.copy(model.center).negate();
        }
      });

    if (!reduced) invalidate();
  });

  return (
    <group>
      {Array.from({ length: COIN_COUNT }, (_, index) => (
        <group
          key={index}
          visible={false}
          ref={(element) => {
            coins.current[index] = element;
          }}
        >
          <group>
            <CroinModel />
          </group>
        </group>
      ))}
    </group>
  );
}

export default function CroinBannerScene() {
  return (
    <SceneCanvas
      camera={{
        position: [0, 0, 3.7],
        fov: 38,
      }}
      fallback={null}
    >
      <StudioLighting />
      <FallingCroins />
    </SceneCanvas>
  );
}
