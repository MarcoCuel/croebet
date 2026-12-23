import { useRef, type RefObject } from "react";
import { cardFace, flipCard, floatingPiece, flyCard, landCard, moveTokens, relativeRect, tableAnchor, tableTiming, travelCard, useTableTimeline, type CardMovement, type Rect, type TableMotionOptions } from "./motion";

export type TableCardSnapshot = {
  id: string;
  value: number;
  hidden?: boolean;
  label?: string;
};

function cardPositions(board: HTMLElement) {
  const bounds = board.getBoundingClientRect();
  return new Map(Array.from(board.querySelectorAll<HTMLElement>("[data-table-card]"), element => [
    element.dataset.tableCard!, {
      rect: relativeRect(element, bounds), hidden: element.hasAttribute("data-table-hidden"),
      local: element.hasAttribute("data-table-local-card"),
      element,
    },
  ]));
}

export function useCardMotion(board: RefObject<HTMLElement | null>, revision: number, scope: string,
  movements: Record<string, CardMovement>, options: TableMotionOptions, onAnimating?: (busy: boolean) => void,
  tokenMoves: { from: string; to: string; count: number }[] = [], animateInitial = false,
) {
  const playedFrom = useRef<{ id: string; revision: number; scope: string; rect: Rect } | null>(null);
  useTableTimeline(board, revision, scope, options, cardPositions, (table, timeline, previous, current) => {
    const bounds = table.getBoundingClientRect();
    const deck = tableAnchor(table, "deck");
    if (!deck) return;
    const deckRect = relativeRect(deck, bounds);
    const entries = Object.entries(movements);
    const hasDiscard = entries.some(([, move]) => move.kind === "discard");
    const afterShuffle = entries.some(([, move]) => move.kind === "shuffle") ? 0.18 : 0;
    const lastOrder = Math.max(1, ...entries.map(([, move]) => move.order));
    const stagger = Math.min(tableTiming.stagger, 1.35 / lastOrder);
    for (const [id, move] of entries) {
      const origin = previous?.get(id);
      const target = current.get(id);
      const offset = move.order * stagger;
      const anchor = move.from ? tableAnchor(table, move.from) : null;
      const captured = playedFrom.current;
      const start = captured && captured.id === id && captured.revision + 1 === revision && captured.scope === scope
        ? captured.rect : origin?.rect ?? (anchor ? relativeRect(anchor, bounds) : deckRect);
      if (move.kind === "shuffle") {
        const art = cardFace(deck);
        if (anchor && art) {
          const piece = floatingPiece(table, art.cloneNode(true) as HTMLElement, start, "invisible overflow-hidden rounded-lg");
          if (piece) {
            timeline.set(piece, { visibility: "visible" }, offset);
            travelCard(timeline, piece, { x: start.left, y: start.top, rotation: 6 }, { x: deckRect.left, y: deckRect.top, rotation: 0 }, offset);
            timeline.set(piece, { visibility: "hidden" }, offset + tableTiming.travel);
          }
        }
      } else if (move.kind === "collect" && origin) {
        const art = cardFace(deck);
        if (art) {
          const piece = floatingPiece(table, art.cloneNode(true) as HTMLElement, start, "invisible overflow-hidden rounded-lg");
          if (piece) {
            piece.dataset.tableCollecting = "";
            timeline.set(piece, { visibility: "visible" }, offset);
            travelCard(timeline, piece, { x: start.left, y: start.top }, { x: deckRect.left, y: deckRect.top, width: deckRect.width, height: deckRect.height, rotation: -6 }, offset);
            timeline.set(piece, { visibility: "hidden" }, offset + tableTiming.travel);
          }
        }
      } else if (target) {
        const drawing = move.kind === "draw" || move.kind === "deal";
        if (drawing && origin) {
          // A held card can be reclassified during reconciliation; it never
          // leaves the hand for a second deal or draw animation.
          landCard(timeline, target.element, origin.rect, target.rect, offset, { rotation: 0, duration: tableTiming.reorder, reveal: origin.hidden && !target.hidden && !target.local });
          continue;
        }
        const discardDelay = move.afterDiscard ? tableTiming.travel : drawing ? 0.16 : 0;
        const at = offset + (hasDiscard ? discardDelay : 0) + (drawing ? afterShuffle : 0);
        const reveal = !target.local && !target.hidden && (origin?.hidden ?? true);
        flyCard(table, timeline, target.element, start, target.rect, at, { reveal, rotation: drawing ? -6 : 0 });
      }
    }
    for (const [id, target] of current) {
      if (movements[id]) continue;
      const origin = previous?.get(id);
      if (!origin) continue;
      if (Math.abs(origin.rect.left - target.rect.left) > 1 || Math.abs(origin.rect.top - target.rect.top) > 1) {
        landCard(timeline, target.element, origin.rect, target.rect, 0, { rotation: 0, duration: tableTiming.reorder });
      }
      if (origin.hidden && !target.hidden && !target.local) {
        flipCard(timeline, cardFace(target.element), 180, 0, 0);
      }
    }
    for (const move of tokenMoves) {
      const from = tableAnchor(table, move.from), to = tableAnchor(table, move.to);
      const art = to?.querySelector("[data-table-token]");
      if (art) moveTokens(table, timeline, { from, to, art, count: move.count, at: timeline.duration() });
    }
  }, onAnimating, true, animateInitial);

  return (target: EventTarget) => {
    const table = board.current;
    if (!table || !(target instanceof Element)) return;
    const card = target.closest<HTMLElement>("[data-table-card][data-table-local-card]")
      ?? table.querySelector<HTMLElement>("[data-table-local-card][data-table-selected]");
    const face = card?.querySelector("[data-table-hand-face]");
    if (card?.dataset.tableCard && face) {
      playedFrom.current = { id: card.dataset.tableCard, revision, scope, rect: relativeRect(face, table.getBoundingClientRect()) };
    }
  };
}
