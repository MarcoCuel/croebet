"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Group } from "three";

import { BannerSceneReady } from "./banner-scene-ready";
import { SceneCanvas } from "@/three/canvas/scene-canvas";
import {
  CroinModel,
  CROIN_DIAMETER,
  CROIN_BOUNDING_RADIUS,
} from "@/three/models/croin-model";
import { StudioLighting } from "@/three/lighting/studio-lighting";

const TAU = Math.PI * 2;

const MIN_LANES = 7;
const MAX_LANES = 15;
const LANE_DENSITY = 6;

const MIN_COINS = 6;
const MAX_COINS = 8;

const COIN_SIZE = 0.5;
const COIN_CLEARANCE = 1.05;

const FALL_DURATION = 5;
const FALL_SPEED_VARIATION = 2;

const MIN_SPAWN_INTERVAL = 0.5;
const MAX_SPAWN_INTERVAL = 1.05;
const SPAWN_RETRY_INTERVAL = 0.15;

const LANE_GAP = 0.8;
const WIDE_RATIO = 1.5;

const COINS = [
  {
    size: 1.04,
    tilt: [0.2, 0, -0.25],
    angle: 0.4,
    spinDuration: 6,
    direction: 1,
  },
  {
    size: 0.96,
    tilt: [-0.25, 0, 0.3],
    angle: -0.5,
    spinDuration: 7,
    direction: -1,
  },
  {
    size: 1.06,
    tilt: [0.35, 0, -0.15],
    angle: 0.8,
    spinDuration: 5.5,
    direction: 1,
  },
  {
    size: 0.98,
    tilt: [-0.15, 0, 0.25],
    angle: -0.7,
    spinDuration: 6.5,
    direction: -1,
  },
  {
    size: 1.02,
    tilt: [0.15, 0, -0.3],
    angle: 0.2,
    spinDuration: 7.5,
    direction: 1,
  },
  {
    size: 0.94,
    tilt: [-0.3, 0, 0.2],
    angle: -0.9,
    spinDuration: 6,
    direction: -1,
  },
  {
    size: 1.05,
    tilt: [0.28, 0, 0.15],
    angle: 0.6,
    spinDuration: 7,
    direction: 1,
  },
  {
    size: 1,
    tilt: [-0.18, 0, -0.2],
    angle: -0.3,
    spinDuration: 6.5,
    direction: -1,
  },
] as const;

const MAX_SCALE = Math.max(
  ...COINS.map((coin) => coin.size),
);

type CoinMotion = {
  position: number | null;
  startedAt: number;
  duration: number;
  spinOffset: number;
};

type SpawnLayout = {
  laneCount: number;
  activeCount: number;
  availableWidth: number;
  baseScale: number;
  travel: number;
};

type SpawnState = {
  nextSpawnAt: number;
  lastPosition: number | null;
};

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function randomItem<T>(items: T[]): T {
  return items[
    Math.floor(Math.random() * items.length)
  ];
}

function createCoinMotion(): CoinMotion {
  return {
    position: null,
    startedAt: -Infinity,
    duration: 0,
    spinOffset: 0,
  };
}

function isActive(motion: CoinMotion, time: number) {
  return (
    motion.position !== null &&
    time >= motion.startedAt &&
    time < motion.startedAt + motion.duration
  );
}

function getFallDuration(index: number) {
  const speedMultiplier = Math.max(
    0.1,
    1 + (COINS[index].size - 1) * FALL_SPEED_VARIATION,
  );

  return FALL_DURATION / speedMultiplier;
}

function getCoinRadius(index: number, baseScale: number) {
  return (
    CROIN_BOUNDING_RADIUS *
    baseScale *
    COINS[index].size
  );
}

function getCoinY(
  motion: CoinMotion,
  time: number,
  travel: number,
) {
  const progress =
    (time - motion.startedAt) / motion.duration;

  return travel * (0.5 - progress);
}

function getSpawnInterval(activeCount: number) {
  const multiplier = MAX_COINS / activeCount;

  return (
    randomBetween(
      MIN_SPAWN_INTERVAL,
      MAX_SPAWN_INTERVAL,
    ) * multiplier
  );
}

function getTrajectoryClearance(
  index: number,
  position: number,
  duration: number,
  time: number,
  motions: CoinMotion[],
  layout: SpawnLayout,
) {
  const {
    activeCount,
    availableWidth,
    baseScale,
    travel,
  } = layout;

  const x = position * availableWidth * 0.5;
  const y = travel * 0.5;
  const speed = travel / duration;
  const radius = getCoinRadius(index, baseScale);

  let clearance = Infinity;

  for (let other = 0; other < activeCount; other++) {
    if (other === index) continue;

    const neighbor = motions[other];

    if (
      neighbor.position === null ||
      !isActive(neighbor, time)
    ) {
      continue;
    }

    const neighborX =
      neighbor.position * availableWidth * 0.5;

    const neighborY = getCoinY(
      neighbor,
      time,
      travel,
    );

    const neighborSpeed =
      travel / neighbor.duration;

    const neighborRadius = getCoinRadius(
      other,
      baseScale,
    );

    const remainingTime =
      neighbor.startedAt +
      neighbor.duration -
      time;

    const overlapTime = Math.min(
      duration,
      remainingTime,
    );

    const relativeY = y - neighborY;
    const relativeSpeed = neighborSpeed - speed;

    const closestTime =
      Math.abs(relativeSpeed) > 0.00001
        ? Math.max(
            0,
            Math.min(
              overlapTime,
              -relativeY / relativeSpeed,
            ),
          )
        : 0;

    const closestY =
      relativeY + relativeSpeed * closestTime;

    const distance = Math.hypot(
      x - neighborX,
      closestY,
    );

    const requiredDistance =
      (radius + neighborRadius) * COIN_CLEARANCE;

    clearance = Math.min(
      clearance,
      distance - requiredDistance,
    );
  }

  return clearance;
}

function pickSpawnPosition(
  index: number,
  duration: number,
  time: number,
  motions: CoinMotion[],
  layout: SpawnLayout,
  lastPosition: number | null,
) {
  const { laneCount } = layout;

  const previousPosition = motions[index].position;
  const laneStep = 2 / (laneCount - 1);

  const candidates: number[] = [];

  for (let lane = 0; lane < laneCount; lane++) {
    const position = -1 + lane * laneStep;

    const clearance = getTrajectoryClearance(
      index,
      position,
      duration,
      time,
      motions,
      layout,
    );

    if (clearance >= 0) {
      candidates.push(position);
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  const preferred = candidates.filter((position) => {
    const differentFromPrevious =
      previousPosition === null ||
      Math.abs(position - previousPosition) >=
        laneStep * 0.99;

    const differentFromLast =
      lastPosition === null ||
      Math.abs(position - lastPosition) >=
        laneStep * 1.99;

    return differentFromPrevious && differentFromLast;
  });

  if (preferred.length > 0) {
    return randomItem(preferred);
  }

  return randomItem(candidates);
}

function spawnCoin(
  time: number,
  motions: CoinMotion[],
  layout: SpawnLayout,
  spawnState: SpawnState,
) {
  const available: number[] = [];

  for (let index = 0; index < layout.activeCount; index++) {
    if (!isActive(motions[index], time)) {
      available.push(index);
    }
  }

  while (available.length > 0) {
    const candidate = Math.floor(
      Math.random() * available.length,
    );

    const index = available[candidate];

    available.splice(candidate, 1);

    const duration = getFallDuration(index);

    const position = pickSpawnPosition(
      index,
      duration,
      time,
      motions,
      layout,
      spawnState.lastPosition,
    );

    if (position === null) continue;

    const motion = motions[index];

    motion.position = position;
    motion.startedAt = time;
    motion.duration = duration;
    motion.spinOffset = Math.random() * TAU;

    spawnState.lastPosition = position;

    return true;
  }

  return false;
}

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
  const spinners = useRef<(Group | null)[]>([]);

  const motions = useRef<CoinMotion[]>(
    COINS.map(() => createCoinMotion()),
  );

  const spawnState = useRef<SpawnState>({
    nextSpawnAt: -FALL_DURATION * 1.3,
    lastPosition: null,
  });

  const elapsed = useRef(0);
  const onScreen = useRef(true);

  const reduced = usePrefersReducedMotion();

  const canvas = useThree(
    (state) => state.gl.domElement,
  );

  const invalidate = useThree(
    (state) => state.invalidate,
  );

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen.current =
          entry?.isIntersecting ?? false;

        if (onScreen.current) {
          invalidate();
        }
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

    const { width, height } = state.viewport;

    if (width <= 0 || height <= 0) return;

    if (!reduced) {
      elapsed.current += Math.min(delta, 0.05);
    }

    const time = elapsed.current;
    const ratio = width / height;

    const laneCount = Math.max(
      MIN_LANES,
      Math.min(
        MAX_LANES,
        Math.round(ratio * LANE_DENSITY),
      ),
    );

    const activeCount =
      ratio >= WIDE_RATIO
        ? MAX_COINS
        : MIN_COINS;

    const virtualLaneCount = activeCount / 2;
    const virtualLaneWidth = width / virtualLaneCount;

    const desiredScale =
      (height * COIN_SIZE) / CROIN_DIAMETER;

    const maximumScale =
      (virtualLaneWidth * LANE_GAP) /
      (CROIN_BOUNDING_RADIUS * 2 * MAX_SCALE);

    const baseScale = Math.min(
      desiredScale,
      maximumScale,
    );

    const maxRadius =
      CROIN_BOUNDING_RADIUS *
      baseScale *
      MAX_SCALE;

    const availableWidth = Math.max(
      0,
      width - maxRadius * 2,
    );

    const padding = height * 0.04;

    const travel =
      height + maxRadius * 2 + padding * 2;

    const layout: SpawnLayout = {
      laneCount,
      activeCount,
      availableWidth,
      baseScale,
      travel,
    };

    for (
      let index = activeCount;
      index < MAX_COINS;
      index++
    ) {
      motions.current[index].startedAt = -Infinity;
    }

    const scheduler = spawnState.current;

    let attempts = 0;

    while (
      scheduler.nextSpawnAt <= time &&
      attempts < 64
    ) {
      const spawned = spawnCoin(
        scheduler.nextSpawnAt,
        motions.current,
        layout,
        scheduler,
      );

      scheduler.nextSpawnAt += spawned
        ? getSpawnInterval(activeCount)
        : SPAWN_RETRY_INTERVAL;

      attempts++;
    }

    for (let index = 0; index < MAX_COINS; index++) {
      const coin = coins.current[index];
      const spinner = spinners.current[index];

      if (!coin || !spinner) continue;

      const motion = motions.current[index];
      const config = COINS[index];

      coin.visible =
        index < activeCount &&
        isActive(motion, time);

      if (!coin.visible || motion.position === null) {
        continue;
      }

      const age = time - motion.startedAt;

      const x =
        motion.position * availableWidth * 0.5;

      const y = getCoinY(
        motion,
        time,
        travel,
      );

      coin.position.set(x, y, 0);

      coin.scale.setScalar(
        baseScale * config.size,
      );

      spinner.rotation.y =
        config.angle +
        motion.spinOffset +
        (age / config.spinDuration) *
          TAU *
          config.direction;
    }

    if (!reduced) {
      invalidate();
    }
  });

  return (
    <group>
      {COINS.map((config, index) => (
        <group
          key={index}
          visible={false}
          ref={(element) => {
            coins.current[index] = element;
          }}
        >
          <group rotation={[...config.tilt]}>
            <group
              ref={(element) => {
                spinners.current[index] = element;
              }}
            >
              <CroinModel />
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}

export default function CroinBannerScene({ onReady }: { onReady: (image: string) => void }) {
  return (
    <SceneCanvas
      camera={{
        position: [0, 0, 3.7],
        fov: 38,
      }}
      fallback={null}
    >
      <StudioLighting />
      <BannerSceneReady onReady={onReady} />
      <FallingCroins />
    </SceneCanvas>
  );
}