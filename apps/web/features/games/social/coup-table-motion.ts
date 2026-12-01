import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { coupActionLabels, type SocialView } from "@croebet/shared";

type Court = NonNullable<SocialView["coup"]>;
type CoinSnapshot = { coins: number[]; pending: Court["pending"] };
type TableSnapshot = CoinSnapshot & { step: number; ownHand: Court["ownHand"] };

function animateCoins(board: HTMLElement, court: Court, previous: CoinSnapshot, bounds: DOMRect, timeline: gsap.core.Timeline) {
  const treasury = board.querySelector("[data-coup-treasury]");
  const layer = board.querySelector("[data-coup-motion-layer]");
  const piece = treasury?.firstElementChild;
  if (!treasury || !layer || !piece) return;

  const pieces: HTMLElement[] = [];
  const deltas = court.seats.map(({ coins }, seat) => coins - previous.coins[seat]);
  const seatStack = (seat: number) => board.querySelector(`[data-coup-coins="${seat}"]`);
  function fly(from: Element | null, to: Element | null, amount: number) {
    if (!from || !to || !piece || !layer) return;
    const start = from.getBoundingClientRect();
    const end = to.getBoundingClientRect();
    const count = Math.min(amount, 10);
    for (let index = 0; index < count; index++) {
      const coin = piece.cloneNode() as HTMLElement;
      coin.style.cssText = "left:0;top:0";
      layer.append(coin);
      pieces.push(coin);
      const x = start.left + start.width / 2 - bounds.left - coin.offsetWidth / 2;
      const y = start.bottom - bounds.top - coin.offsetHeight / 2 - 8;
      const toX = x + end.left + (end.width - start.width) / 2 - start.left;
      const toY = y + end.bottom - start.bottom;
      const at = index * 0.055;
      timeline.set(coin, { x, y, opacity: 0 }, 0)
        .set(coin, { opacity: 1 }, at)
        .to(coin, { x: toX, y: toY, duration: 0.38 }, at)
        .to(coin, { opacity: 0, duration: 0.12 }, at + 0.33);
    }
  }

  const play = court.lastPlay ?? previous.pending;
  const theft = play?.action === coupActionLabels.steal || play?.action === "Extorsão";
  if (theft && play.target !== undefined) {
    const { actor, target } = play;
    const amount = Math.min(deltas[actor], -deltas[target]);
    if (amount > 0) {
      fly(seatStack(target), seatStack(actor), amount);
      deltas[actor] -= amount;
      deltas[target] += amount;
    }
  }

  for (const [seat, delta] of deltas.entries()) {
    if (delta > 0) fly(treasury, seatStack(seat), delta);
    if (delta < 0) fly(seatStack(seat), treasury, -delta);
  }
  const cleanup = () => pieces.forEach(piece => piece.remove());
  timeline.eventCallback("onComplete", cleanup);
  return cleanup;
}

export function useCoupTableMotion(boardRef: RefObject<HTMLElement | null>, court: Court, step: number, ownSeat: number | undefined, enabled: boolean) {
  const previous = useRef<TableSnapshot>({ step, coins: court.seats.map(({ coins }) => coins), pending: court.pending, ownHand: court.ownHand });
  const animate = useEffectEvent((previous: TableSnapshot) => {
    const board = boardRef.current;
    const deck = board?.querySelector("[data-coup-deck]");
    if (!board || !deck || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const origin = deck.getBoundingClientRect();
    const bounds = board.getBoundingClientRect();
    let removeCoins: (() => void) | undefined;
    const context = gsap.context(() => {
      const timeline = gsap.timeline({ defaults: { ease: "power2.inOut" } });

      function draw(card: HTMLElement, at: number, faceUp: boolean) {
        const target = card.getBoundingClientRect();
        const face = card.querySelector("[data-coup-flip]");
        timeline.set(card, { visibility: "hidden" }, 0)
          .set(card, { visibility: "visible", zIndex: 30 }, at)
          .fromTo(card, { x: origin.left - target.left, y: origin.top - target.top }, { x: 0, y: 0, duration: 0.3 }, at)
          .set(card, { clearProps: "transform,visibility,zIndex" }, at + 0.3);
        if (face && faceUp) {
          timeline.set(face, { rotationY: 180 }, 0)
            .to(face, { rotationY: 0, duration: 0.24 }, at + 0.12)
            .set(face, { clearProps: "transform" }, at + 0.36);
        }
      }

      for (const event of court.cardEvents ?? []) {
        const hand = board.querySelector<HTMLElement>(`[data-coup-seat="${event.seat}"]`);
        if (!hand) continue;
        const at = timeline.duration();
        const hidden = Array.from(hand.querySelectorAll<HTMLElement>("[data-coup-hidden]"));
        const local = ownSeat === event.seat;
        if (event.kind === "loss") {
          const revealed = hand.querySelector<HTMLElement>("[data-coup-revealed]:last-child");
          const face = revealed?.querySelector("[data-coup-flip]");
          const marker = revealed?.querySelector("[data-coup-loss-marker]");
          if (!revealed || !face || !marker) continue;

          const [remaining] = hidden;
          if (hidden.length === 1 && court.seats[event.seat].revealed.length === 1) {
            const distance = revealed.offsetLeft - remaining.offsetLeft;
            const overlapRem = Number(getComputedStyle(hand).getPropertyValue("--coup-card-overlap"));
            const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
            const offset = overlapRem * rootFontSize / 2;
            const [first, second] = previous.ownHand;
            const lostFirst = local && first !== second && second === court.ownHand[0];
            const start = lostFirst ? distance - offset : offset;
            timeline.fromTo(remaining, { x: start }, { x: 0, duration: 0.28 }, at)
              .fromTo(revealed, { x: -start }, { x: 0, duration: 0.28 }, at)
              .set([remaining, revealed], { clearProps: "transform" }, at + 0.28);
          }
          const showBack = !local || previous.ownHand.length === 0;
          if (showBack) {
            timeline.fromTo(face, { rotationY: 180 }, { rotationY: 0, duration: 0.34 }, at)
              .set(face, { clearProps: "transform" }, at + 0.34);
          }
          timeline.fromTo(marker, { opacity: 0 }, { opacity: 1, duration: 0.14 }, at + 0.2)
            .set(marker, { clearProps: "opacity" }, at + 0.34);
          continue;
        }

        if (event.kind === "draw") {
          hidden.slice(-2).forEach((card, index) => draw(card, at + index * 0.12, local));
          continue;
        }

        const card = hidden[local ? court.proofSlot ?? 0 : 0];
        const proof = board.querySelector("[data-coup-proof]");
        const face = proof?.querySelector("[data-coup-flip]");
        if (!card || !proof || !face) continue;
        const target = card.getBoundingClientRect();
        timeline.set(proof, { x: target.left - bounds.left, y: target.top - bounds.top, visibility: "visible" }, at)
          .fromTo(face, { rotationY: 180 }, { rotationY: 0, duration: 0.22 }, at)
          .to(proof, { x: origin.left - bounds.left, y: origin.top - bounds.top, duration: 0.26 }, at + 0.48)
          .to(face, { rotationY: 180, duration: 0.2 }, at + 0.54)
          .set(proof, { clearProps: "transform,visibility" }, at + 0.74)
          .set(face, { clearProps: "transform" }, at + 0.74);
        draw(card, at + 0.74, local);
      }
      removeCoins = animateCoins(board, court, previous, bounds, timeline);
    }, board);
    return () => {
      context.revert();
      removeCoins?.();
    };
  });

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { step, coins: court.seats.map(({ coins }) => coins), pending: court.pending, ownHand: court.ownHand };
    if (enabled && step === last.step + 1 && last.coins.length === court.seats.length) {
      return animate(last);
    }
  }, [court.ownHand, court.pending, court.seats, enabled, step]);
}
