import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { coupActionLabels, type SocialView } from "@croebet/shared";

type Court = NonNullable<SocialView["coup"]>;
type CoinSnapshot = { coins: number[]; pending: Court["pending"] };
type ExchangeCard = { art: HTMLElement; x: number; y: number; width: number; height: number };
type TableSnapshot = CoinSnapshot & {
  step: number;
  ownHand: Court["ownHand"];
  ownSeat: number | undefined;
  exchangeHand?: ExchangeCard[];
};

const cardLanding = 0.48;

function animateCoins(board: HTMLElement, court: Court, previous: CoinSnapshot, bounds: DOMRect, timeline: gsap.core.Timeline) {
  const treasury = board.querySelector("[data-coup-treasury]");
  const layer = board.querySelector("[data-coup-motion-layer]");
  const piece = treasury?.firstElementChild;
  if (!treasury || !layer || !piece) return;

  const pieces: HTMLElement[] = [];
  const deltas = court.seats.map(({ coins }, seat) => coins - previous.coins[seat]);
  const seatStack = (seat: number) => board.querySelector(`[data-coup-coins="${seat}"]`);
  let startAt = timeline.duration();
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
      const at = startAt + index * 0.08;
      gsap.set(coin, { x, y, opacity: 0, scale: 0.9 });
      timeline.to(coin, { opacity: 1, scale: 1.08, duration: 0.15 }, at)
        .to(coin, { x: toX, duration: 0.56 }, at)
        .to(coin, { y: Math.min(y, toY) - 18, duration: 0.25, ease: "power2.out" }, at)
        .to(coin, { y: toY, scale: 0.92, duration: 0.31, ease: "power2.inOut" }, at + 0.25)
        .to(coin, { opacity: 0, duration: 0.12 }, at + 0.5);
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
      startAt = timeline.duration();
    }
  }

  for (const [seat, delta] of deltas.entries()) {
    if (delta > 0) fly(treasury, seatStack(seat), delta);
    if (delta < 0) fly(seatStack(seat), treasury, -delta);
  }
  return () => pieces.forEach(piece => piece.remove());
}

export function useCoupTableMotion(boardRef: RefObject<HTMLElement | null>, court: Court,
  { step, phase, turn }: Pick<SocialView, "step" | "phase" | "turn">,
  ownSeat: number | undefined, enabled: boolean, onAnimating?: (busy: boolean) => void, timeScale = 1) {
  const previous = useRef<TableSnapshot | null>(null);
  const activeTimeline = useRef<gsap.core.Timeline | null>(null);
  useLayoutEffect(() => { activeTimeline.current?.timeScale(timeScale); }, [timeScale]);
  const animate = useEffectEvent((previous: TableSnapshot) => {
    const board = boardRef.current;
    const deck = board?.querySelector("[data-coup-deck]");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!board || !deck || document.hidden || reduced.matches) return;

    const origin = deck.getBoundingClientRect();
    const bounds = board.getBoundingClientRect();
    const context = gsap.context(() => {}, board);
    const { timeline, removeCoins, returnedCards } = context.add(() => {
      const timeline = gsap.timeline({ paused: true, defaults: { ease: "power2.inOut" } });
      const returnedCards: HTMLElement[] = [];

      function draw(card: HTMLElement, at: number, faceUp: boolean) {
        const target = card.getBoundingClientRect();
        const face = card.querySelector("[data-coup-flip]");
        gsap.set(card, { visibility: "hidden", x: origin.left - target.left, y: origin.top - target.top, rotation: -6 });
        timeline.set(card, { visibility: "visible", zIndex: 30 }, at)
          .to(card, { x: 0, y: 0, rotation: 0, duration: cardLanding }, at)
          .set(card, { clearProps: "transform,visibility,zIndex" }, at + cardLanding);
        if (face && faceUp) {
          gsap.set(face, { rotationY: 180 });
          timeline.to(face, { rotationY: 0, duration: 0.32 }, at + 0.16)
            .set(face, { clearProps: "transform" }, at + cardLanding);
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
            timeline.fromTo(remaining, { x: start }, { x: 0, duration: 0.43 }, at)
              .fromTo(revealed, { x: -start }, { x: 0, duration: 0.43 }, at)
              .set(remaining, { clearProps: "transform" }, at + 0.43);
          } else if (hidden.length === 0) {
            const alreadyRevealed = hand.querySelector<HTMLElement>("[data-coup-revealed]:first-child");
            if (alreadyRevealed && alreadyRevealed !== revealed) {
              const distance = revealed.offsetLeft - alreadyRevealed.offsetLeft;
              timeline.fromTo(alreadyRevealed, { x: distance }, { x: 0, duration: 0.43 }, at)
                .fromTo(revealed, { x: -distance }, { x: 0, duration: 0.43 }, at)
                .set(alreadyRevealed, { clearProps: "transform" }, at + 0.43);
            }
          }
          gsap.set(marker, { opacity: 0, scale: 0.85 });
          timeline.to(revealed, { y: -10, duration: 0.21, ease: "power2.out" }, at)
            .to(revealed, { y: 0, duration: 0.27 }, at + 0.27)
            .set(revealed, { clearProps: "transform" }, at + 0.54);
          const showBack = !local || previous.ownHand.length === 0;
          if (showBack) {
            gsap.set(face, { rotationY: 180 });
            timeline.to(face, { rotationY: 0, duration: 0.34 }, at + 0.13)
              .set(face, { clearProps: "transform" }, at + 0.47);
          }
          timeline.to(marker, { opacity: 1, scale: 1, duration: 0.2, ease: "power2.out" }, at + 0.49)
            .set(marker, { clearProps: "opacity,transform" }, at + 0.69);
          continue;
        }

        if (event.kind === "draw") {
          hidden.slice(-2).forEach((card, index) => draw(card, at + index * 0.21, local));
          continue;
        }

        if (event.kind === "return") {
          const returned = previous.exchangeHand?.at(local ? court.returnSlot ?? -1 : -1);
          const layer = board.querySelector("[data-coup-motion-layer]");
          if (!returned || !layer) continue;
          const card = document.createElement("span");
          card.dataset.coupReturning = "";
          card.className = "absolute top-0 left-0 overflow-hidden rounded-lg [perspective:700px]";
          card.append(returned.art);
          layer.append(card);
          returnedCards.push(card);
          gsap.set(card, { x: returned.x, y: returned.y, width: returned.width, height: returned.height, visibility: "hidden" });
          timeline.set(card, { visibility: "visible" }, at)
            .to(card, {
              x: origin.left - bounds.left, y: origin.top - bounds.top,
              width: origin.width, height: origin.height, rotation: -6, duration: cardLanding,
            }, at);
          if (local) timeline.to(returned.art, { rotationY: 180, duration: 0.28 }, at + 0.08);
          timeline.set(card, { visibility: "hidden" }, at + cardLanding);
          continue;
        }

        const card = hidden[local ? court.proofSlot ?? 0 : 0];
        const proof = board.querySelector("[data-coup-proof]");
        const face = proof?.querySelector("[data-coup-flip]");
        if (!card || !proof || !face) continue;
        const target = card.getBoundingClientRect();
        const deckX = origin.left - bounds.left;
        const deckY = origin.top - bounds.top;
        const revealAt = at + 0.22;
        const returnAt = revealAt + 0.32 + 0.42;
        const drawAt = returnAt + 0.34;
        gsap.set(face, { rotationY: 180 });
        timeline.set(proof, { x: target.left - bounds.left, y: target.top - bounds.top, visibility: "visible" }, at)
          .to(proof, { x: deckX, y: deckY - origin.height * 0.24, scale: 1.13, duration: 0.32, ease: "power2.out" }, at)
          .to(face, { rotationY: 0, duration: 0.32 }, revealAt)
          .to(face, { rotationY: 180, duration: 0.25 }, returnAt)
          .to(proof, { y: deckY, scale: 1, duration: 0.34 }, returnAt)
          .set(proof, { clearProps: "transform,visibility" }, drawAt)
          .set(face, { clearProps: "transform" }, drawAt);
        draw(card, drawAt, local);
      }
      return { timeline, returnedCards, removeCoins: animateCoins(board, court, previous, bounds, timeline) };
    });
    if (!timeline.duration()) { context.revert(); return; }
    const finish = () => {
      if (activeTimeline.current !== timeline) return;
      activeTimeline.current = null;
      board.removeAttribute("data-coup-animating");
      removeCoins?.();
      returnedCards.forEach(card => card.remove());
      onAnimating?.(false);
    };
    const skip = () => {
      if (!document.hidden && !reduced.matches) return;
      context.revert();
      finish();
    };
    document.addEventListener("visibilitychange", skip);
    reduced.addEventListener("change", skip);
    activeTimeline.current = timeline;
    board.setAttribute("data-coup-animating", "");
    onAnimating?.(true);
    timeline.eventCallback("onComplete", finish).timeScale(timeScale).play();
    return () => {
      document.removeEventListener("visibilitychange", skip);
      reduced.removeEventListener("change", skip);
      context.revert();
      finish();
    };
  });

  const snapshot = useEffectEvent((): TableSnapshot => {
    const current: TableSnapshot = { step, coins: court.seats.map(({ coins }) => coins), pending: court.pending, ownHand: court.ownHand, ownSeat };
    const board = boardRef.current;
    if (!enabled || phase !== "exchange" || !board) return current;
    // React removes the chosen card before the next layout effect. Save the exchange hand before GSAP moves any of its cards.
    const bounds = board.getBoundingClientRect();
    current.exchangeHand = Array.from(board.querySelectorAll<HTMLElement>(`[data-coup-seat="${turn}"] [data-coup-hidden] [data-coup-flip]`), art => {
      const { left, top, width, height } = art.getBoundingClientRect();
      return { art: art.cloneNode(true) as HTMLElement, x: left - bounds.left, y: top - bounds.top, width, height };
    });
    return current;
  });
  useLayoutEffect(() => {
    const last = previous.current;
    const current = snapshot();
    previous.current = current;
    if (enabled && last && last.ownSeat === ownSeat && step === last.step + 1 && last.coins.length === current.coins.length) {
      return animate(last);
    }
  }, [enabled, ownSeat, step]);
}
