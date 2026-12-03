import type { RefObject } from "react";
import { gsap } from "gsap";
import {
  cardFace, flipCard, floatingCard, floatingPiece, flyCardArt, relativeRect, tableAnchor, travelCard, useTableTimeline,
  type Rect, type TableMotionOptions, type Timeline,
} from "../table-2d/motion";
import type { SoloTableState } from "./table-model";

const timing = { deal: 0.25, draw: 0.28, discard: 0.28, transfer: 0.29, settle: 0.12, reorder: 0.22, shuffle: 0.17 };

type CardPosition = { element: HTMLElement; rect: Rect; hidden: boolean; hand?: string; interactive: boolean };
type Transfer = { origin: Rect; destination: Rect; card?: CardPosition; sourceFace?: HTMLElement; arrivesAt?: number };

function capture(board: HTMLElement) {
  const bounds = board.getBoundingClientRect();
  const cards = new Map<string, CardPosition>();
  const hands = new Map<string, { last: Rect; clip: Rect; element: HTMLElement; scroll: number; hidden: boolean }>();
  for (const element of board.querySelectorAll<HTMLElement>("[data-table-card]")) {
    const hand = element.closest<HTMLElement>('[data-table-anchor^="hand:"]');
    const key = hand?.dataset.tableAnchor;
    const rect = relativeRect(element, bounds);
    const hidden = element.hasAttribute("data-table-hidden");
    cards.set(element.dataset.tableCard!, {
      element, rect, hand: key, hidden,
      interactive: !!hand?.hasAttribute("data-table-live-hand"),
    });
    if (key && hand) {
      const layout = hands.get(key);
      if (layout) layout.last = rect;
      else hands.set(key, { last: rect, clip: relativeRect(hand, bounds), element: hand, scroll: hand.scrollLeft, hidden });
    }
  }
  const discard = tableAnchor(board, "discard");
  return { cards, hands, discard: discard && relativeRect(discard, bounds) };
}

type Layout = ReturnType<typeof capture>;

function handPosition(layout: Layout, seat: number | undefined, id: string) {
  const card = layout.cards.get(id);
  const hand = layout.hands.get(`hand:${seat}`);
  if (!hand) return card?.rect;
  const rect = card?.rect ?? hand.last;
  const left = rect.left + hand.scroll - hand.element.scrollLeft;
  // Large hands keep their scroll position and capped stacks share their visible edge.
  return { ...rect, left: gsap.utils.clamp(hand.clip.left, Math.max(hand.clip.left, hand.clip.left + hand.clip.width - rect.width), left) };
}

function hideDuringFlight(timeline: Timeline, card: CardPosition, until: number) {
  const visual = card.interactive ? cardFace(card.element) : card.element;
  if (!visual) return;
  gsap.set(visual, { opacity: 0 });
  timeline.set(visual, { clearProps: "opacity" }, until);
}

function fly(board: HTMLElement, timeline: Timeline, art: HTMLElement, from: Rect, to: Rect, at: number,
  duration: number, kind: string, card?: CardPosition, reveal = false) {
  const piece = flyCardArt(board, timeline, art, from, to, at, { duration, reveal, flipDuration: duration * 0.58 });
  if (!piece) return;
  piece.dataset.soloFlight = kind;
  if (card) hideDuringFlight(timeline, card, at + duration);
}

function centerX(rects: Rect[]) {
  return (Math.min(...rects.map(rect => rect.left)) + Math.max(...rects.map(rect => rect.left + rect.width))) / 2;
}

function moveHand(board: HTMLElement, timeline: Timeline, cards: Transfer[], back: HTMLElement, at: number, source: string) {
  const group = floatingPiece(board, document.createElement("span"), { left: 0, top: 0, width: 0, height: 0 });
  if (!group) return;
  group.dataset.soloTransfer = source;
  const dx = centerX(cards.map(card => card.destination)) - centerX(cards.map(card => card.origin));
  const dy = Math.max(...cards.map(({ destination }) => destination.top + destination.height))
    - Math.max(...cards.map(({ origin }) => origin.top + origin.height));
  const settleAt = at + timing.transfer;
  const end = settleAt + timing.settle;

  for (const { origin, destination, card, sourceFace, arrivesAt } of cards) {
    const conceal = !!sourceFace && (!card || card.hidden);
    const art = (conceal ? sourceFace : card && cardFace(card.element)) ?? back;
    const piece = floatingCard(board, art, origin);
    if (!piece) continue;
    group.append(piece);
    if (arrivesAt === undefined) gsap.set(piece, { visibility: "visible" });
    else timeline.set(piece, { visibility: "visible" }, arrivesAt);
    const face = cardFace(piece);
    if (face && conceal) {
      flipCard(timeline, face, 0, 180, at, timing.settle);
    } else if (face && card && !card.hidden && !sourceFace) {
      gsap.set(face, { rotationY: 180 });
      flipCard(timeline, face, 180, 0, settleAt, timing.settle);
    }
    travelCard(timeline, piece, { x: origin.left, y: origin.top }, {
      x: destination.left - dx, y: destination.top - dy, width: destination.width, height: destination.height,
    }, settleAt, timing.settle);
    if (card) hideDuringFlight(timeline, card, end);
  }
  travelCard(timeline, group, { x: 0, y: 0 }, { x: dx, y: dy }, at, timing.transfer);
  timeline.set(group, { display: "none" }, end);
}

export function useSoloTableMotion(board: RefObject<HTMLElement | null>, version: number, scope: string,
  state: SoloTableState, options: TableMotionOptions, onAnimating: ((busy: boolean) => void) | undefined, animateInitial: boolean,
  playedFromRef: RefObject<{ id: string; version: number; lift: number } | null>,
) {
  useTableTimeline(board, version, scope, options, capture, (table, timeline, previous, current) => {
    const deck = tableAnchor(table, "deck");
    const back = deck && cardFace(deck);
    if (!deck || !back) return;
    const deckRect = relativeRect(deck, table.getBoundingClientRect());
    const entries = Object.entries(state.motions);
    if (!previous && !entries.some(([, move]) => move.kind === "deal")) return;
    const discarded = entries.find(([, move]) => move.kind === "discard");
    const shuffled = entries.some(([, move]) => move.kind === "shuffle");
    const afterDiscard = discarded ? timing.discard : 0;
    const groups = new Map<number, Transfer[]>();
    const transferDraws = entries.filter(([, move]) => move.kind === "draw" && move.from !== undefined);
    const start = afterDiscard + (shuffled ? timing.shuffle : 0);
    const addToGroup = (source: number, card: Transfer) => {
      const group = groups.get(source) ?? [];
      group.push(card);
      groups.set(source, group);
    };
    const lastDraw = Math.max(1, ...entries.filter(([, move]) => move.kind === "draw").map(([, move]) => move.order));
    const lastDeal = Math.max(1, ...entries.filter(([, move]) => move.kind === "deal").map(([, move]) => move.order));
    const drawStagger = Math.min(0.058, 0.45 / lastDraw);
    const dealStagger = Math.min(0.037, 0.56 / lastDeal);

    if (shuffled && previous?.discard) {
      fly(table, timeline, back, previous.discard, deckRect, 0, timing.shuffle, "shuffle");
    }

    const localOrigin = playedFromRef.current;
    playedFromRef.current = null;
    for (const [id, move] of entries) {
      const target = current.cards.get(id);
      const destination = move.seat === undefined ? target?.rect : handPosition(current, move.seat, id);
      if (!destination) continue;
      const origin = previous && handPosition(previous, move.from, id);
      const art = (target && cardFace(target.element)) ?? back;
      switch (move.kind) {
        case "discard": {
          const from = origin && localOrigin?.id === id && localOrigin.version === version - 1
            ? { ...origin, top: origin.top + localOrigin.lift } : origin ?? deckRect;
          fly(table, timeline, art, from, destination, shuffled ? timing.shuffle : 0,
            timing.discard, "discard", target, !!previous?.cards.get(id)?.hidden);
          break;
        }
        case "draw":
        case "deal": {
          const dealing = move.kind === "deal";
          const at = dealing ? move.order * dealStagger + (move.seat === undefined ? timing.deal : 0)
            : start + move.order * drawStagger;
          if (origin && move.from !== undefined) {
            fly(table, timeline, back, deckRect, origin, at, timing.draw, "draw");
            addToGroup(move.from, { origin, destination, card: target, arrivesAt: at + timing.draw });
          } else {
            fly(table, timeline, art, deckRect, destination, at, dealing ? timing.deal : timing.draw, move.kind, target, !!target && !target.hidden);
          }
          break;
        }
        case "swap": {
          if (move.from === undefined || !previous || (!previous.cards.has(id) && !target)) break;
          if (origin) {
            const source = previous.cards.get(id);
            const sourceFace = source && !source.hidden ? cardFace(source.element) ?? undefined : undefined;
            addToGroup(move.from, { origin, destination, card: target, sourceFace });
          }
          break;
        }
      }
    }

    const groupAt = transferDraws.length ? start + timing.draw + Math.max(...transferDraws.map(([, move]) => move.order)) * drawStagger : start;
    for (const [source, group] of groups) {
      // Paint in source order so the overlap stays intact while the whole stack travels.
      group.sort((a, b) => a.origin.left - b.origin.left);
      moveHand(table, timeline, group, back, groupAt, String(source));
    }

    for (const [id, target] of current.cards) {
      if (state.motions[id] || !target.hand) continue;
      const origin = previous?.cards.get(id);
      const oldHand = previous?.hands.get(target.hand);
      if (origin?.hand === target.hand) {
        const x = origin.rect.left - target.rect.left + (oldHand?.scroll ?? 0) - (current.hands.get(target.hand)?.scroll ?? 0);
        const y = origin.rect.top - target.rect.top;
        if (Math.abs(x) > 1 || Math.abs(y) > 1) {
          gsap.set(target.element, { x, y });
          timeline.to(target.element, { x: 0, y: 0, duration: timing.reorder, ease: "power2.out", clearProps: "transform" }, 0);
        }
      }
      const face = !target.hidden && (origin?.hidden ?? oldHand?.hidden) ? cardFace(target.element) : null;
      if (face) {
        gsap.set(face, { rotationY: 180 });
        flipCard(timeline, face, 180, 0, afterDiscard, timing.settle);
        timeline.set(face, { clearProps: "transform" }, afterDiscard + timing.settle);
      }
    }
  }, onAnimating, true, animateInitial);
}
