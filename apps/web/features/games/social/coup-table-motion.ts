import type { RefObject } from "react";
import { coupActionLabels, type CoupCard, type SocialView } from "@croebet/shared";
import { cardFace, flipCard, floatingPiece, landCard, moveTokens, relativeRect, tableAnchor, tableTiming, travelCard, useTableTimeline, type TableMotionOptions } from "../table-2d/motion";

type Court = NonNullable<SocialView["coup"]>;
function cardKey(card: CoupCard) {
  return typeof card === "string" ? card : `${card.role}:${card.variant}`;
}

type ExchangeCard = { art: HTMLElement; rect: ReturnType<typeof relativeRect> };
type TableSnapshot = {
  coins: number[];
  pending: Court["pending"];
  ownHand: string[];
  exchangeHand?: ExchangeCard[];
};

export function useCoupTableMotion(boardRef: RefObject<HTMLElement | null>, court: Court,
  { step, phase, turn }: Pick<SocialView, "step" | "phase" | "turn">,
  ownSeat: number | undefined, enabled: boolean, onAnimating: ((busy: boolean) => void) | undefined,
  motion: TableMotionOptions, live: boolean,
) {
  useTableTimeline(boardRef, step, `${motion.scope ?? ""}:${ownSeat ?? "public"}`, motion, (board): TableSnapshot => {
    const current: TableSnapshot = { coins: court.seats.map(seat => seat.coins), pending: court.pending, ownHand: court.ownHand.map(cardKey) };
    if (!enabled || phase !== "exchange") return current;
    // A returned card leaves the DOM on commit. Capture only the current viewer's rendered exchange.
    const bounds = board.getBoundingClientRect();
    const hand = tableAnchor(board, `hand:${turn}`);
    current.exchangeHand = Array.from(hand?.querySelectorAll<HTMLElement>("[data-coup-hidden]") ?? []).flatMap(card => {
      const art = cardFace(card);
      return art ? [{ art: art.cloneNode(true) as HTMLElement, rect: relativeRect(card, bounds) }] : [];
    });
    return current;
  }, (board, timeline, previous) => {
    const deck = tableAnchor(board, "deck");
    if (!deck) return;
    const bounds = board.getBoundingClientRect();
    const origin = relativeRect(deck, bounds);
    const draw = (card: HTMLElement, at: number, reveal: boolean) => landCard(timeline, card, origin, relativeRect(card, bounds), at, { reveal });

    if (!previous) {
      const cards = board.querySelectorAll<HTMLElement>("[data-coup-hidden]");
      cards.forEach((card, index) => draw(card, index * tableTiming.stagger, card.closest("[data-coup-seat]")?.getAttribute("data-coup-seat") === String(ownSeat)));
      return;
    }
    if (previous.coins.length !== court.seats.length) return;
    for (const event of court.cardEvents ?? []) {
      const hand = tableAnchor(board, `hand:${event.seat}`);
      if (!hand) continue;
      const at = timeline.duration();
      const hidden = Array.from(hand.querySelectorAll<HTMLElement>("[data-coup-hidden]"));
      const local = ownSeat === event.seat;
      switch (event.kind) {
        case "loss": {
          const revealedCards = Array.from(hand.querySelectorAll<HTMLElement>("[data-coup-revealed]"));
          const count = event.count ?? 1;
          const remaining = hidden.length === 1 && revealedCards.length === 1 ? hidden[0]
            : hidden.length === 0 && revealedCards.length > 1 ? revealedCards[0] : null;
          for (const revealed of revealedCards.slice(-count)) {
            const marker = revealed.querySelector("[data-coup-loss-marker]");
            if (!marker) continue;
            const face = cardFace(revealed);
            if (count === 1 && remaining && remaining !== revealed) {
              const distance = revealed.offsetLeft - remaining.offsetLeft;
              const overlap = Number(getComputedStyle(hand).getPropertyValue("--coup-card-overlap"));
              const offset = overlap * parseFloat(getComputedStyle(document.documentElement).fontSize) / 2;
              const [first, second] = previous.ownHand;
              const [remainingCard] = court.ownHand;
              const lostFirst = local && remainingCard !== undefined && first !== second && second === cardKey(remainingCard);
              const start = !hidden.length ? distance : lostFirst ? distance - offset : offset;
              travelCard(timeline, remaining, { x: start }, { x: 0 }, at, 0.43);
              travelCard(timeline, revealed, { x: -start }, { x: 0 }, at, 0.43);
              timeline.set(remaining, { clearProps: "transform" }, at + 0.43);
            }
            timeline.set(marker, { opacity: 0, scale: 0.85 }, 0)
              .to(revealed, { y: -10, duration: 0.21, ease: "power2.out" }, at)
              .to(revealed, { y: 0, duration: 0.27 }, at + 0.27)
              .set(revealed, { clearProps: "transform" }, at + 0.54)
              .to(marker, { opacity: 1, scale: 1, duration: 0.2, ease: "power2.out" }, at + 0.49)
              .set(marker, { clearProps: "opacity,transform" }, at + 0.69);
            if (face && (!local || previous.ownHand.length === 0)) {
              timeline.set(face, { rotationY: 180 }, 0);
              flipCard(timeline, face, 180, 0, at + 0.13, 0.34);
              timeline.set(face, { clearProps: "transform" }, at + 0.47);
            }
          }
          break;
        }
        case "draw":
          hidden.slice(-2).forEach((card, index) => draw(card, at + index * 0.21, local));
          break;
        case "return": {
          const returned = previous.exchangeHand?.at(local ? court.returnSlot ?? -1 : -1);
          if (!returned) break;
          const { art, rect } = returned;
          const card = floatingPiece(board, art, rect, "invisible overflow-hidden rounded-lg [perspective:700px]");
          if (!card) break;
          card.dataset.coupReturning = "";
          timeline.set(card, { visibility: "visible" }, at);
          travelCard(timeline, card, { x: rect.left, y: rect.top }, {
            x: origin.left, y: origin.top, width: origin.width, height: origin.height, rotation: -6,
          }, at);
          if (local) flipCard(timeline, art, 0, 180, at + 0.08, 0.28);
          timeline.set(card, { visibility: "hidden" }, at + tableTiming.travel);
          break;
        }
        case "proof": {
          const card = hidden[local ? court.proofSlot ?? 0 : 0];
          const proof = board.querySelector<HTMLElement>("[data-coup-proof]");
          if (!card || !proof) break;
          const face = cardFace(proof);
          const target = relativeRect(card, bounds);
          const revealAt = at + 0.22;
          const returnAt = revealAt + 0.32 + 0.42;
          const drawAt = returnAt + 0.34;
          const shown = { x: origin.left, y: origin.top - origin.height * 0.24, scale: 1.13 };
          timeline.set(proof, { visibility: "visible" }, at);
          if (face) timeline.set(face, { rotationY: 180 }, at);
          travelCard(timeline, proof, { x: target.left, y: target.top }, shown, at, 0.32, "power2.out");
          flipCard(timeline, face, 180, 0, revealAt);
          flipCard(timeline, face, 0, 180, returnAt, 0.25);
          travelCard(timeline, proof, shown, { x: origin.left, y: origin.top, scale: 1 }, returnAt, 0.34);
          timeline.set(proof, { clearProps: "transform,visibility" }, drawAt);
          if (face) timeline.set(face, { clearProps: "transform" }, drawAt);
          draw(card, drawAt, local);
          break;
        }
      }
    }

    const treasury = tableAnchor(board, "treasury");
    const art = treasury?.firstElementChild;
    if (!treasury || !art) return;
    const deltas = court.seats.map(({ coins }, seat) => coins - previous.coins[seat]);
    const stack = (seat: number) => tableAnchor(board, `coins:${seat}`);
    const play = court.lastPlay ?? previous.pending;
    if ((play?.action === coupActionLabels.steal || play?.action === "Extorsão") && play.target !== undefined) {
      const { actor, target } = play;
      const count = Math.min(deltas[actor], -deltas[target]);
      if (count > 0) {
        moveTokens(board, timeline, { from: stack(target), to: stack(actor), art, count, at: timeline.duration(), bottom: true });
        deltas[actor] -= count;
        deltas[target] += count;
      }
    }
    const at = timeline.duration();
    for (const [seat, delta] of deltas.entries()) {
      if (delta) moveTokens(board, timeline, { from: delta > 0 ? treasury : stack(seat), to: delta > 0 ? stack(seat) : treasury, art, count: Math.abs(delta), at, bottom: true });
    }
  }, busy => {
    boardRef.current?.toggleAttribute("data-coup-animating", busy);
    onAnimating?.(busy);
  }, enabled, live && step === 0);
}
