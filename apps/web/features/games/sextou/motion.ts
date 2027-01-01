import { useLayoutEffect, useRef, type RefObject } from "react";

type Spot = { x: number; y: number; width: number; height: number; area: string; node: HTMLElement };
const reducedMotion = "(prefers-reduced-motion: reduce)";
const easing = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/** Moves played cards to their row and paid rows to whoever paid. The state is already confirmed by the server. */
export function useSextouMotion(root: RefObject<HTMLElement | null>, moment: string, payer: number | null) {
  const previous = useRef(new Map<number, Spot>());

  useLayoutEffect(() => {
    const board = root.current;
    if (!board) return;
    const origin = board.getBoundingClientRect();
    const measure = (node: HTMLElement) => {
      const { left, top, width, height } = node.getBoundingClientRect();
      return { x: left - origin.left, y: top - origin.top, width, height };
    };
    const before = previous.current;
    const current = new Map<number, Spot>();
    // A card on its way is listed twice, in the row and among the plays. The row comes first and wins.
    for (const node of board.querySelectorAll<HTMLElement>("[data-sextou-card]")) {
      const card = Number(node.dataset.sextouCard);
      if (!current.has(card)) current.set(card, { ...measure(node), area: node.dataset.sextouArea!, node });
    }
    previous.current = current;
    if (!before.size || window.matchMedia(reducedMotion).matches) return;

    for (const [card, spot] of current) {
      const from = before.get(card);
      if (spot.area !== "row" || !from || from.area === "row") continue;
      spot.node.animate([
        { transformOrigin: "0 0", transform: `translate(${from.x - spot.x}px, ${from.y - spot.y}px) scale(${from.width / spot.width})` },
        { transformOrigin: "0 0", transform: "none" },
      ], { duration: 420, easing });
    }

    const target = payer === null ? null : board.querySelector<HTMLElement>(`[data-sextou-play="${payer}"]`);
    if (!target) return;
    const to = measure(target);
    const ghosts = [...before.values()].filter(spot => spot.area === "row" && !current.has(Number(spot.node.dataset.sextouCard))).map((spot, index) => {
      const ghost = spot.node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-sextou-card");
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, { position: "absolute", left: `${spot.x}px`, top: `${spot.y}px`, width: `${spot.width}px`, margin: "0", zIndex: "20", pointerEvents: "none" });
      board.append(ghost);
      const flight = ghost.animate([
        { transform: "none", opacity: 1 },
        { transform: `translate(${to.x + to.width / 2 - spot.x - spot.width / 2}px, ${to.y + to.height / 2 - spot.y - spot.height / 2}px) scale(0.35)`, opacity: 0.2 },
      ], { duration: 560, delay: 60 * index, easing: "ease-in", fill: "both" });
      flight.onfinish = () => ghost.remove();
      return { ghost, flight };
    });
    return () => ghosts.forEach(({ ghost, flight }) => { flight.cancel(); ghost.remove(); });
  }, [root, moment, payer]);
}
