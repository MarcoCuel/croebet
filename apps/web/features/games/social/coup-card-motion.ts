import { useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";
import { gsap } from "gsap";
import type { SocialView } from "@croebet/shared";

type Court = NonNullable<SocialView["coup"]>;

export function useCoupCardMotion(boardRef: RefObject<HTMLElement | null>, court: Court, step: number, ownSeat: number | undefined, enabled: boolean) {
  const previousStep = useRef(step);
  const animate = useEffectEvent(() => {
    const board = boardRef.current;
    const deck = board?.querySelector("[data-coup-deck]");
    if (!board || !deck || !court.cardEvents?.length || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const origin = deck.getBoundingClientRect();
    const bounds = board.getBoundingClientRect();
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
        const hand = board.querySelector(`[data-coup-seat="${event.seat}"]`);
        if (!hand) continue;
        const at = timeline.duration();
        if (event.kind === "loss") {
          const face = Array.from(hand.querySelectorAll("[data-coup-revealed] [data-coup-flip]")).at(-1);
          if (face) timeline.fromTo(face, { rotationY: 180 }, { rotationY: 0, duration: 0.34 }, at)
            .set(face, { clearProps: "transform" });
          continue;
        }

        const hidden = Array.from(hand.querySelectorAll<HTMLElement>("[data-coup-hidden]"));
        const local = ownSeat === event.seat;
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
    }, board);
    return () => context.revert();
  });

  useLayoutEffect(() => {
    const next = step === previousStep.current + 1;
    previousStep.current = step;
    if (enabled && next) return animate();
  }, [enabled, step]);
}
