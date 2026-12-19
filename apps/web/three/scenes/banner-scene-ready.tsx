"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";

/** Capture a completed frame, rather than revealing an empty WebGL canvas. */
export function BannerSceneReady({ onReady }: { onReady: (image: string) => void }) {
  const captured = useRef(false);
  const frames = useRef(0);
  useFrame(({ gl, scene, camera, invalidate }) => {
    if (captured.current) return;
    if (++frames.current < 3) { invalidate(); return; }
    gl.render(scene, camera);
    captured.current = true;
    onReady(gl.domElement.toDataURL("image/png"));
  });
  return null;
}
