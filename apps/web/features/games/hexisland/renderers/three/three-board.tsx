"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { OrbitControls, useCursor } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { Board } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { SceneCanvas } from "@/three/canvas/scene-canvas";
import type { BoardRendererProps } from "../types";
import { Boat, City, House, Road } from "./pieces";
import { TerrainProps } from "./props";
import { C, FRAME_OUT, G, frameRing, std, tileRing, tint } from "./kit";
import {
  BOARD_R, FOV, TILE_H, TILE_TOP, WATER_Y, cameraHome, edgeWorld, fitDistance, hexWorld, portWorld, robberSpot, vertexWorld,
} from "./layout";
import { portTexture, tokenTexture } from "./textures";

function useMarkerHover() {
  const [hover, setHover] = useState(false);
  const canvas = useThree(state => state.gl.domElement);
  useCursor(hover, "pointer", "", canvas);
  return {
    hover,
    bind: {
      onPointerOver: (event: ThreeEvent<PointerEvent>) => { event.stopPropagation(); setHover(true); },
      onPointerOut: () => setHover(false),
    },
  };
}

const ghostMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

/* ───────── marcadores de seleção ───────── */

function SpotMarker({ id, x, z, ring, onPick }: { id: string; x: number; z: number; ring: boolean; onPick: (id: string) => void }) {
  const { hover, bind } = useMarkerHover();
  return (
    <group position={[x, TILE_TOP + 0.06, z]} userData={{ pick: id }}>
      <group scale={hover ? 1.35 : 1}>
        {ring ? (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.26, 0.04, 8, 32]} />
            <meshBasicMaterial color={hover ? "#fff6a8" : "#ffffff"} transparent opacity={hover ? 1 : 0.85} />
          </mesh>
        ) : (
          <mesh>
            <sphereGeometry args={[0.1, 16, 12]} />
            <meshBasicMaterial color={hover ? "#fff6a8" : "#ffffff"} />
          </mesh>
        )}
      </group>
      <mesh material={ghostMat} {...bind} onClick={(e) => { e.stopPropagation(); onPick(id); }} dispose={null}>
        <sphereGeometry args={[0.26, 10, 8]} />
      </mesh>
    </group>
  );
}

function RoadMarker({ board, id, onPick }: { board: Board; id: string; onPick: (id: string) => void }) {
  const { hover, bind } = useMarkerHover();
  const e = edgeWorld(board, id);
  return (
    <group position={[e.x, TILE_TOP + 0.07, e.z]} rotation={[0, e.angle, 0]} userData={{ pick: id }}>
      <group>
        <mesh scale={[e.length * 0.7, 0.05, hover ? 0.19 : 0.14]} geometry={G.box} dispose={null}>
          <meshBasicMaterial color={hover ? "#fff6a8" : "#ffffff"} transparent opacity={0.85} />
        </mesh>
      </group>
      <mesh material={ghostMat} geometry={G.box} scale={[e.length * 0.8, 0.2, 0.32]} {...bind} onClick={(ev) => { ev.stopPropagation(); onPick(id); }} dispose={null} />
    </group>
  );
}

function HexMarker({ id, x, z, onPick }: { id: string; x: number; z: number; onPick: (id: string) => void }) {
  const { hover, bind } = useMarkerHover();
  return (
    <group position={[x, TILE_TOP + 0.015, z]} userData={{ pick: id }}>
      <mesh geometry={tileRing} scale={[1, hover ? 0.09 : 0.05, 1]} dispose={null}>
        <meshBasicMaterial color={hover ? "#fff6a8" : "#ffffff"} />
      </mesh>
      <mesh geometry={G.hex} scale={[0.95, 0.04, 0.95]} {...bind} onClick={(e) => { e.stopPropagation(); onPick(id); }} dispose={null}>
        <meshBasicMaterial color="#ffffff" transparent opacity={hover ? 0.4 : 0.14} depthWrite={false} />
      </mesh>
    </group>
  );
}

/* ───────── cena ───────── */

function Scene({ view, skin, interaction, onPick }: BoardRendererProps) {
  const { board } = view;
  const hexes = Object.values(board.hexes);
  const colorOf = (owner: string) => skin.playerColors[Math.max(0, view.players.findIndex((p) => p.id === owner)) % skin.playerColors.length]!;
  const legal = new Set(interaction.legal);
  const robberAt = robberSpot(board.hexes[view.robberHex]!);
  const ocean = std(tint(skin.ocean.top, -0.04), 0.22, 0.08);
  const wood = std(C.wood, 0.85);
  const woodDark = std(C.woodDark, 0.9);

  return (
    <>
      <hemisphereLight args={["#ffffff", "#8aa6c4", 0.8]} />
      <directionalLight
        position={[7, 13, 6]} intensity={1.8} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005}
        shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-camera-near={1} shadow-camera-far={40}
      />

      {/* diorama: moldura de madeira com a água dentro */}
      <mesh geometry={G.hex} rotation={[0, Math.PI / 6, 0]} position={[0, -0.4, 0]} scale={[FRAME_OUT, WATER_Y - 0.1 + 0.4, FRAME_OUT]} material={woodDark} receiveShadow castShadow dispose={null} />
      <mesh geometry={G.hex} rotation={[0, Math.PI / 6, 0]} position={[0, -0.4, 0]} scale={[BOARD_R, WATER_Y + 0.4, BOARD_R]} material={ocean} receiveShadow dispose={null} />
      <mesh geometry={frameRing} position={[0, WATER_Y - 0.1, 0]} scale={[1, 0.34, 1]} material={wood} receiveShadow castShadow dispose={null} />

      {hexes.map((h) => {
        const { x, z } = hexWorld(h);
        const t = skin.terrain[h.terrain];
        const tex = h.token ? tokenTexture(h.token, skin) : undefined;
        return (
          <group key={h.id} position={[x, 0, z]} userData={{ hex: h.id }}>
            <mesh geometry={G.hex} position={[0, WATER_Y - 0.02, 0]} scale={[0.985, TILE_H + 0.02, 0.985]}
              material={[std(t.shade, 0.9), std(t.base, 0.95), std(t.shade, 0.9)]} castShadow receiveShadow dispose={null} />
            <mesh geometry={G.hex} position={[0, TILE_TOP - 0.005, 0]} scale={[0.9, 0.018, 0.9]} material={std(tint(t.base, 0.1), 0.95)} receiveShadow dispose={null} />
            <group position={[0, TILE_TOP, 0]}><TerrainProps terrain={h.terrain} /></group>
            {h.token && (
              <group position={[0, TILE_TOP, 0]}>
                <mesh geometry={G.cyl} material={std("#d9c79a", 0.7)} scale={[0.3, 0.045, 0.3]} castShadow dispose={null} />
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0465, 0]}>
                  <circleGeometry args={[0.285, 40]} />
                  <meshStandardMaterial map={tex ?? null} color={tex ? "#ffffff" : skin.token.fill} roughness={0.6} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}

      {board.ports.map((p) => {
        const w = portWorld(board, p);
        const tex = portTexture(p.type, skin);
        const flag = p.type === "any" ? "#5b6b85" : skin.resources[p.type].color;
        return (
          <group key={p.edge} userData={{ port: p.type }}>
            {w.piers.map((v, i) => {
              // o píer vai do vértice da costa até a borda do selo (não por cima dele)
              const dx = w.badge.x - v.x, dz = w.badge.z - v.z;
              const full = Math.hypot(dx, dz), len = Math.max(full - 0.3, 0.05);
              const mx = v.x + (dx / full) * (len / 2), mz = v.z + (dz / full) * (len / 2);
              return (
                <mesh key={i} geometry={G.box} material={wood} position={[mx, WATER_Y + 0.01, mz]}
                  rotation={[0, -Math.atan2(dz, dx), 0]} scale={[len, 0.05, 0.07]} receiveShadow castShadow dispose={null} />
              );
            })}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[w.badge.x, WATER_Y + 0.05, w.badge.z]}>
              <circleGeometry args={[0.3, 40]} />
              <meshStandardMaterial map={tex ?? null} color={tex ? "#ffffff" : "#f7f1df"} roughness={0.5} />
            </mesh>
            <group position={[w.boat.x, WATER_Y + 0.02, w.boat.z]} rotation={[0, w.boatYaw, 0]}><Boat flag={flag} /></group>
          </group>
        );
      })}

      {Object.entries(view.roads).map(([id, owner]) => {
        const e = edgeWorld(board, id);
        const col = colorOf(owner);
        return (
          <group key={id} position={[e.x, TILE_TOP, e.z]} rotation={[0, e.angle, 0]} userData={{ road: id, owner }}>
            <Road length={e.length * 0.66} fill={col.fill} stroke={col.stroke} />
          </group>
        );
      })}

      {Object.entries(view.buildings).map(([id, b]) => {
        const p = vertexWorld(board, id);
        const col = colorOf(b.owner);
        return (
          <group key={id} position={[p.x, TILE_TOP, p.z]} userData={{ building: id, kind: b.kind, owner: b.owner }}>
            {b.kind === "city" ? <City fill={col.fill} stroke={col.stroke} /> : <House fill={col.fill} stroke={col.stroke} />}
          </group>
        );
      })}

      <group position={[robberAt.x, robberAt.y, robberAt.z]} userData={{ robber: true }}>
        <mesh geometry={G.pawn} material={std("#2c2c33", 0.45, 0.1)} scale={0.95} castShadow dispose={null} />
      </group>

      {interaction.kind === "robber" && hexes.filter((h) => legal.has(h.id)).map((h) => {
        const { x, z } = hexWorld(h);
        return <HexMarker key={h.id} id={h.id} x={x} z={z} onPick={onPick} />;
      })}
      {interaction.kind === "road" && Object.keys(board.edges).filter((id) => legal.has(id)).map((id) => (
        <RoadMarker key={id} board={board} id={id} onPick={onPick} />
      ))}
      {(interaction.kind === "settlement" || interaction.kind === "city") && Object.keys(board.vertices).filter((id) => legal.has(id)).map((id) => {
        const p = vertexWorld(board, id);
        return <SpotMarker key={id} id={id} x={p.x} z={p.z} ring={interaction.kind === "city"} onPick={onPick} />;
      })}
    </>
  );
}

type CameraControls = ComponentRef<typeof OrbitControls>;

function Camera({ controls, onUnavailable }: {
  controls: RefObject<CameraControls | null>;
  onUnavailable: () => void;
}) {
  const camera = useThree(state => state.camera);
  const { width, height } = useThree(state => state.size);
  const invalidate = useThree(state => state.invalidate);
  const canvas = useThree(state => state.gl.domElement);
  const moved = useRef(false);
  const distance = width > 0 && height > 0 ? fitDistance(width / height) : 17;

  useLayoutEffect(() => {
    const control = controls.current;
    if (!control || moved.current || width <= 0 || height <= 0) return;
    camera.position.set(...cameraHome(distance));
    control.update();
    control.saveState();
    invalidate();
  }, [camera, controls, distance, height, invalidate, width]);

  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onUnavailable);
    return () => canvas.removeEventListener("webglcontextlost", onUnavailable);
  }, [canvas, onUnavailable]);

  return <OrbitControls ref={controls} enablePan={false} enableDamping
    minPolarAngle={0.3} maxPolarAngle={1.3} minDistance={6} maxDistance={distance * 1.6} onStart={() => { moved.current = true; }} />;
}

function Unavailable({ onUnavailable }: { onUnavailable: () => void }) {
  useEffect(onUnavailable, [onUnavailable]);
  return null;
}

export default function ThreeBoard({ onUnavailable, ...props }: BoardRendererProps & { onUnavailable: () => void }) {
  const controls = useRef<CameraControls>(null);
  return <div data-board-3d className="relative size-full overflow-hidden rounded-panel bg-surface" role="group" aria-label="Tabuleiro 3D">
    <SceneCanvas shadows="percentage" gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: FOV, near: 0.1, far: 120, position: cameraHome(17) }}
      fallback={<Unavailable onUnavailable={onUnavailable} />}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; }}>
      <Scene {...props} />
      <Camera controls={controls} onUnavailable={onUnavailable} />
    </SceneCanvas>
    <Button type="button" size="sm" variant="secondary" className="absolute top-3 right-3"
      onClick={() => controls.current?.reset()}>Recentrar</Button>
  </div>;
}
