"use client";

import { useEffect, useRef, type RefObject } from "react";
import Image from "next/image";
import { aviadorLimits, aviadorMultiplier, type AviadorRound } from "@croebet/shared";
import { cn } from "@/lib/utils";
import { formatMultiplier } from "./format";

export type Flight = { round: AviadorRound; /** performance.now() da decolagem. */ startedAt: number };
type BoardProps = { flight: Flight | null; onFrame: RefObject<((multiplier: number) => void) | null> };

const width = 1000;
const height = 500;
/** Posição da cauda no quadro. O avião sobe rápido e depois plana, sem indicar a queda. */
function planeAt(elapsed: number, still: boolean) {
  const progress = 1 - Math.exp(-elapsed / 4500);
  const sway = still ? 0 : Math.sin(elapsed / 900) * 0.025 * progress;
  return { x: width * (0.02 + 0.7 * progress + sway), y: height * (0.97 - 0.66 * progress ** 1.7 - sway) };
}

export function AviadorBoard({ flight, onFrame }: BoardProps) {
  const curve = useRef<SVGPathElement>(null);
  const area = useRef<SVGPathElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const clouds = useRef<HTMLDivElement>(null);
  const value = useRef<HTMLParagraphElement>(null);
  const status = flight?.round.status ?? "idle";

  useEffect(() => {
    // Fora do React durante o voo; entre rodadas o avião volta para a pista.
    if (!flight && plane.current) { plane.current.style.left = "2%"; plane.current.style.top = "97%"; }
    if (flight?.round.status !== "flying") return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const limit = flight.round.autoTarget ?? aviadorLimits.maxMultiplier;
    let frame = 0;
    const draw = () => {
      const elapsed = Math.max(0, performance.now() - flight.startedAt);
      const { x, y } = planeAt(elapsed, still);
      const line = `M0 ${height}Q${x * 0.62} ${height} ${x} ${y}`;
      curve.current?.setAttribute("d", line);
      area.current?.setAttribute("d", `${line}V${height}Z`);
      if (plane.current) { plane.current.style.left = `${x / width * 100}%`; plane.current.style.top = `${y / height * 100}%`; }
      if (clouds.current && !still) clouds.current.style.transform = `translateX(-${elapsed / 160 % 50}%)`;
      const multiplier = Math.min(limit, aviadorMultiplier(elapsed));
      if (value.current) value.current.textContent = formatMultiplier(multiplier);
      onFrame.current?.(multiplier);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [flight, onFrame]);

  const round = flight?.round;
  return <div className="relative isolate h-72 overflow-hidden rounded-panel bg-contrast/3 text-white sm:h-96 xl:h-[28rem]" data-status={status}>
    <div className="absolute inset-0 -z-10 bg-linear-to-t from-ranking-gold/16 via-ranking-gold/3 to-transparent inset-shadow-[0_0_2rem] inset-shadow-ranking-gold/50" />
    <div ref={clouds} className="absolute inset-y-0 left-0 -z-10 flex w-[200%] blur-xl" aria-hidden="true">
      {[0, 1].map(copy => <div key={copy} className="relative w-1/2">
        <span className="absolute top-[8%] left-[12%] h-6 w-1/4 bg-white/8" /><span className="absolute top-[24%] left-[58%] h-8 w-1/5 bg-white/6" />
        <span className="absolute top-[46%] left-[30%] h-6 w-1/6 bg-white/6" /><span className="absolute top-[62%] left-[74%] h-7 w-1/5 bg-white/8" />
      </div>)}
    </div>
    <p className="absolute top-4 right-4 text-xs font-semibold text-ranking-gold">MÁX. {formatMultiplier(aviadorLimits.maxMultiplier)}</p>

    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true"
      className={cn("absolute inset-0 size-full transition-opacity duration-300", status !== "flying" && "opacity-0")}>
      <path ref={area} className="fill-ranking-gold/20" />
      <path ref={curve} className="fill-none stroke-ranking-gold" strokeWidth={5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
    <div ref={plane} aria-hidden="true" style={{ left: "2%", top: "97%" }}
      className={cn("absolute w-32 -translate-x-[6%] -translate-y-[62%] sm:w-44",
        (status === "crashed" || status === "cashed") && "translate-x-[60vw] -translate-y-[40rem] opacity-0 motion-safe:transition-all motion-safe:duration-700 motion-safe:ease-in")}>
      <Image src="/games/aviador/plane.webp" alt="" width={486} height={158} unoptimized priority className="h-auto w-full" />
    </div>

    <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 px-4 text-center">
      {status === "idle" && <>
        <Image src="/games/aviador/logo.webp" alt="Aviador" width={720} height={310} unoptimized priority className="h-auto w-64 sm:w-80" />
        <p className="text-sm font-semibold tracking-widest text-white/80 uppercase">vai de novo besta?</p>
      </>}
      {status === "flying" && <p ref={value} aria-hidden="true" className="text-7xl font-black tabular-nums text-shadow-lg sm:text-9xl">{formatMultiplier(100)}</p>}
      {round?.status === "crashed" && <>
        <p className="text-5xl font-black tracking-tight text-brand uppercase sm:text-7xl">se fudeu</p>
        <p className="text-2xl font-bold tabular-nums text-white/80 sm:text-4xl">{formatMultiplier(round.crash)}</p>
      </>}
      {round?.status === "cashed" && <>
        <p className="text-5xl font-black tabular-nums text-ranking-gold sm:text-7xl">{formatMultiplier(round.cashout)}</p>
        <p className="text-sm font-semibold text-white/80">Desta vez você escapou. O avião ia até {formatMultiplier(round.crash)}.</p>
      </>}
    </div>
  </div>;
}
