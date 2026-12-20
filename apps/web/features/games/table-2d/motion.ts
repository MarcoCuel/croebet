import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";

export type TableMotionOptions = {
  /** Changes when seeking, resetting a connection, or switching who can see a hand. */
  scope?: string;
  paused?: boolean;
  timeScale?: number;
};

export type CardMovement = {
  kind: "deal" | "draw" | "discard" | "swap" | "collect" | "flip" | "shuffle";
  order: number;
  from?: string;
  afterDiscard?: boolean;
};
export type Timeline = gsap.core.Timeline;
export type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;
type Pose = { x?: number; y?: number; width?: number; height?: number; scale?: number; rotation?: number; visibility?: string };

export const tableTiming = { travel: 0.48, stagger: 0.085, reorder: 0.3, flip: 0.32, token: 0.56 };

export function tableAnchor(board: HTMLElement, key: string) {
  return board.querySelector<HTMLElement>(`[data-table-anchor="${CSS.escape(key)}"]`);
}

export function relativeRect(element: Element, bounds: Rect) {
  const rect = element.getBoundingClientRect();
  return { left: rect.left - bounds.left, top: rect.top - bounds.top, width: rect.width, height: rect.height };
}

export function cardFace(element: HTMLElement) {
  return element.querySelector<HTMLElement>("[data-table-card-face]");
}

export function travelCard(timeline: Timeline, card: HTMLElement, from: Pose, to: Pose, at: number, duration = tableTiming.travel, ease?: string) {
  timeline.fromTo(card, from, { ...to, ease: ease ?? "power2.inOut", immediateRender: false, duration }, at);
}

export function flipCard(timeline: Timeline, face: HTMLElement | null, from: number, to: number, at: number, duration = tableTiming.flip) {
  if (face) timeline.fromTo(face, { rotationY: from }, { rotationY: to, duration, immediateRender: false }, at);
}

export function landCard(timeline: Timeline, card: HTMLElement, source: Rect, target: Rect, at: number, {
  reveal = false, rotation = -6, duration = tableTiming.travel,
}: { reveal?: boolean; rotation?: number; duration?: number } = {}) {
  const dx = source.left - target.left;
  const dy = source.top - target.top;
  gsap.set(card, { visibility: "hidden" });
  timeline.set(card, { visibility: "visible", zIndex: 30 }, at);
  travelCard(timeline, card, { x: dx, y: dy, rotation }, { x: 0, y: 0, rotation: 0 }, at, duration);
  const face = cardFace(card);
  if (reveal && face) {
    timeline.set(face, { rotationY: 180 }, at);
    flipCard(timeline, face, 180, 0, at + Math.max(0, duration - tableTiming.flip));
  }
  timeline.set(card, { clearProps: "transform,visibility,zIndex" }, at + duration);
  if (reveal && face) timeline.set(face, { clearProps: "transform" }, at + duration);
}

export function floatingPiece(board: HTMLElement, art: HTMLElement, rect: Rect, className?: string) {
  const layer = board.querySelector("[data-table-motion-layer]");
  if (!layer) return;
  const piece = document.createElement("span");
  piece.className = `absolute top-0 left-0 ${className ?? ""}`;
  piece.append(art);
  layer.append(piece);
  gsap.set(piece, { x: rect.left, y: rect.top, width: rect.width, height: rect.height });
  return piece;
}

let cloneId = 0;

function cloneCardArt(art: HTMLElement) {
  const copy = art.cloneNode(true) as HTMLElement;
  const elements = copy.querySelectorAll("[id]");
  if (!elements.length) return copy;
  const prefix = `table-flight-${++cloneId}-`;
  const ids = new Map(Array.from(elements, element => [element.id, prefix + element.id]));
  for (const element of elements) element.id = ids.get(element.id)!;
  for (const element of copy.querySelectorAll("*")) {
    for (const attribute of element.attributes) {
      if (attribute.localName === "href" && attribute.value.startsWith("#")) {
        const id = ids.get(attribute.value.slice(1));
        if (id) attribute.value = `#${id}`;
      } else if (attribute.value.includes("url(#")) {
        attribute.value = attribute.value.replace(/url\(#([^)]+)\)/g, (reference, id: string) => ids.has(id) ? `url(#${ids.get(id)})` : reference);
      }
    }
  }
  return copy;
}

export function floatingCard(board: HTMLElement, art: HTMLElement, rect: Rect) {
  return floatingPiece(board, cloneCardArt(art), rect, "invisible overflow-hidden rounded-lg [perspective:700px]");
}

/** Use artwork already authorized for the current viewer. */
export function flyCardArt(board: HTMLElement, timeline: Timeline, art: HTMLElement, from: Rect, to: Rect, at: number, {
  reveal = false, rotation = 0, duration = tableTiming.travel, flipDuration = tableTiming.flip,
}: { reveal?: boolean; rotation?: number; duration?: number; flipDuration?: number } = {}) {
  const piece = floatingCard(board, art, from);
  if (!piece) return;
  timeline.set(piece, { visibility: "visible" }, at);
  travelCard(timeline, piece, { x: from.left, y: from.top, rotation },
    { x: to.left, y: to.top, ...(from.width !== to.width ? {width: to.width} : {}),
      ...(from.height !== to.height ? {height: to.height} : {}), rotation: 0 }, at, duration);
  const face = cardFace(piece);
  if (reveal && face) {
    timeline.set(face, { rotationY: 180 }, at);
    flipCard(timeline, face, 180, 0, at + duration - flipDuration, flipDuration);
  }
  timeline.set(piece, { visibility: "hidden" }, at + duration);
  return piece;
}

export function flyCard(board: HTMLElement, timeline: Timeline, card: HTMLElement, from: Rect, to: Rect, at: number, options: {
  reveal?: boolean; rotation?: number;
} = {}) {
  const art = cardFace(card);
  if (!art || !flyCardArt(board, timeline, art, from, to, at, options)) return;
  gsap.set(card, { opacity: 0 });
  timeline.set(card, { clearProps: "opacity" }, at + tableTiming.travel);
}

export function moveTokens(board: HTMLElement, timeline: Timeline, options: {
  from: HTMLElement | null; to: HTMLElement | null; art: Element; count: number; at: number; bottom?: boolean;
}) {
  const { from, to, art, count, at, bottom } = options;
  const layer = board.querySelector("[data-table-motion-layer]");
  if (!from || !to || !layer) return;
  const bounds = layer.getBoundingClientRect();
  const start = relativeRect(from, bounds), end = relativeRect(to, bounds);
  for (let index = 0; index < Math.min(count, 10); index++) {
    const piece = art.cloneNode(true) as HTMLElement;
    piece.style.cssText = "position:absolute;left:0;top:0";
    layer.append(piece);
    const x = start.left + (start.width - piece.offsetWidth) / 2;
    const y = start.top + (bottom ? start.height - 8 : start.height / 2) - piece.offsetHeight / 2;
    const toX = x + end.left - start.left + (end.width - start.width) / 2;
    const toY = y + end.top - start.top + (end.height - start.height) * (bottom ? 1 : 0.5);
    const offset = at + index * 0.08;
    gsap.set(piece, { x, y, opacity: 0, scale: 0.9 });
    timeline.to(piece, { opacity: 1, scale: 1.08, duration: 0.15 }, offset)
      .to(piece, { x: toX, duration: tableTiming.token }, offset)
      .to(piece, { y: Math.min(y, toY) - 18, duration: 0.25, ease: "power2.out" }, offset)
      .to(piece, { y: toY, scale: 0.92, duration: 0.31 }, offset + 0.25)
      .to(piece, { opacity: 0, duration: 0.12 }, offset + 0.5);
  }
}

/** Measures the committed DOM once per visual revision and owns every transient node/tween. */
export function useTableTimeline<T>(
  boardRef: RefObject<HTMLElement | null>, revision: number, scope: string, options: TableMotionOptions,
  capture: (board: HTMLElement) => T,
  compose: (board: HTMLElement, timeline: Timeline, previous: T | undefined, current: T) => void,
  onAnimating?: (busy: boolean) => void, enabled = true, animateInitial = false,
) {
  const previous = useRef<{ revision: number; scope: string; width: number; value: T; initial: boolean } | null>(null);
  const active = useRef<Timeline | null>(null);
  const measure = useEffectEvent(capture);
  const build = useEffectEvent(compose);
  const report = useEffectEvent((busy: boolean) => onAnimating?.(busy));
  const configure = useEffectEvent((timeline: Timeline) => timeline.timeScale(options.timeScale ?? 1).paused(!!options.paused));
  useLayoutEffect(() => {
    const timeline = active.current;
    if (timeline) timeline.timeScale(options.timeScale ?? 1).paused(!!options.paused);
  }, [options.timeScale, options.paused]);
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const last = previous.current;
    const playfield = board.querySelector("[data-table-playfield]") ?? board;
    const size = playfield.getBoundingClientRect();
    const value = measure(board);
    // Strict Mode can set up the first layout effect a second time after cleanup.
    const initial = !last || (last.initial && last.revision === revision && last.scope === scope);
    previous.current = { revision, scope, value, width: size.width, initial };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!enabled || document.hidden || reduced.matches) return;
    if (initial ? !animateInitial : last.scope !== scope || Math.abs(size.width - last.width) > 1 || revision !== last.revision + 1) return;
    const context = gsap.context(() => {}, board);
    const layer = board.querySelector("[data-table-motion-layer]");
    const timeline = context.add(() => {
      const result = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut" } });
      build(board, result, initial ? undefined : last.value, value);
      return result;
    });
    if (!timeline.duration()) {
      context.revert();
      layer?.replaceChildren();
      return;
    }
    function finish() {
      if (active.current !== timeline) return;
      active.current = null;
      observer.disconnect();
      document.removeEventListener("visibilitychange", skip);
      reduced.removeEventListener("change", skip);
      context.revert();
      layer?.replaceChildren();
      board?.removeAttribute("data-table-animating");
      report(false);
    }
    function skip() { if (document.hidden || reduced.matches) finish(); }
    const observer = new ResizeObserver(() => {
      const next = playfield.getBoundingClientRect();
      if (Math.abs(next.width - size.width) > 1 || Math.abs(next.height - size.height) > 1) {
        previous.current = null;
        finish();
      }
    });
    observer.observe(playfield);
    document.addEventListener("visibilitychange", skip);
    reduced.addEventListener("change", skip);
    active.current = timeline;
    board.setAttribute("data-table-animating", "");
    report(true);
    configure(timeline.eventCallback("onComplete", finish));
    return finish;
  }, [boardRef, revision, scope, enabled, animateInitial]);
}
