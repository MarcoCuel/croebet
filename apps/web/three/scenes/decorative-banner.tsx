"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const scenes = {
  croin: dynamic(() => import("./croin-banner-scene"), { ssr: false }),
  crystal: dynamic(() => import("./crystal-ball-banner-scene"), { ssr: false }),
};
const snapshots: Partial<Record<keyof typeof scenes, string>> = {};

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function DecorativeBanner({ kind, className }: { kind: keyof typeof scenes; className?: string }) {
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState(`/three/${kind}-banner.png`);
  useEffect(() => {
    if (snapshots[kind]) {
      const frame = window.requestAnimationFrame(() => {
        setSnapshot(snapshots[kind]!);
        setActive(true);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (typeof window.requestIdleCallback === "function") {
      const request = window.requestIdleCallback(() => setActive(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(request);
    }
    const timer = window.setTimeout(() => setActive(true), 300);
    return () => window.clearTimeout(timer);
  }, [kind]);
  const Scene = scenes[kind];
  return (
    <div aria-hidden="true" className={cn("pointer-events-none select-none", className)} data-testid={`${kind}-banner`} data-ready={ready}>
      <div className={cn("relative w-full", kind === "croin" ? "aspect-square" : "h-full")}>
        {/* A local render preserves the decoration while the GPU prepares the live scene. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={snapshot} alt="" className={cn("absolute inset-0 h-full w-full object-contain transition-opacity duration-300 motion-reduce:transition-none", ready && "opacity-0")} />
        <div className={cn("h-full w-full transition-opacity duration-300 motion-reduce:transition-none", !ready && "opacity-0")}>
          {active && <SceneBoundary><Scene onReady={(image) => { snapshots[kind] = image; setReady(true); }} /></SceneBoundary>}
        </div>
      </div>
    </div>
  );
}
