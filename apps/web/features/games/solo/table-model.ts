import { soloCardPoints, soloColors, type SoloView, type SoloCard } from "@croebet/shared";
import type { TableCardSnapshot } from "../table-2d/card-motion";
import type { CardMovement } from "../table-2d/motion";

type VisualCard = Pick<TableCardSnapshot, "id" | "hidden"> & { card?: SoloCard };
type SoloTableState = {
  round: number;
  serial: number;
  mapping: Record<string, string>;
  logLength: number;
  hands: VisualCard[][];
  discard: VisualCard[];
  motions: Record<string, CardMovement>;
};

export function compareSoloHandCards({ card: left }: VisualCard, { card: right }: VisualCard) {
  if (!left || !right) return Number(!left) - Number(!right);
  const leftColor = left.color === null ? soloColors.length : soloColors.indexOf(left.color);
  const rightColor = right.color === null ? soloColors.length : soloColors.indexOf(right.color);
  return leftColor - rightColor || soloCardPoints(left) - soloCardPoints(right);
}

export function soloTableState(view: SoloView, previous?: SoloTableState): SoloTableState {
  const newRound = !!previous && previous.round !== view.round;
  const old = newRound ? undefined : previous;
  const serial = (previous?.serial ?? 0) + 1;
  const move = old?.logLength === view.log.length ? null : view.move;
  const mapping: Record<string, string> = {};
  const motions: SoloTableState["motions"] = {};
  const used = new Set<string>();
  const discard = view.discard.map((card, index): VisualCard => {
    const known = old?.mapping[card.id];
    const played = old && move && ["play", "swap", "rotate"].includes(move.kind)
      && index === view.discard.length - 1 && old.discard.at(-1)?.card?.id !== card.id;
    const candidate = played && old.hands[move.seat].findLast(item => item.hidden);
    const id = known ?? (candidate ? candidate.id : card.id);
    used.add(id);
    mapping[card.id] = id;
    if (played) motions[id] = { kind: "discard", order: 0, from: `hand:${move.seat}` };
    if (!old && move?.kind === "deal") motions[id] = { kind: "deal", order: 6 };
    return { id, card };
  });
  if (old && old.discard.length > discard.length) {
    motions.shuffle = { kind: "shuffle", order: 0, from: "discard" };
  }

  const hands = view.players.map((player, seat) => {
    let source = seat;
    if (move?.kind === "swap" && move.target !== undefined) {
      if (seat === move.seat) source = move.target;
      else if (seat === move.target) source = move.seat;
    }
    if (move?.kind === "rotate") source = (seat - view.direction + view.players.length) % view.players.length;
    const before = old?.hands[source] ?? [];
    // A hand that becomes private again keeps only visual slot identity.
    const knownIds = new Set(player.hand?.map(card => old?.mapping[card.id]));
    const candidates = before.filter(card => !used.has(card.id) && !knownIds.has(card.id));
    return Array.from({ length: player.handCount }, (_, index): VisualCard => {
      const card = player.hand?.[index];
      const known = card && old?.mapping[card.id];
      const candidate = known || (!card || source !== seat ? candidates.shift()?.id : undefined);
      const id = candidate || card?.id || `hidden:${view.round}:${seat}:${serial}:${index}`;
      used.add(id);
      if (card) mapping[card.id] = id;

      if (newRound || (!old && move?.kind === "deal")) {
        motions[id] = { kind: "deal", order: index * view.players.length + (seat - view.turn + view.players.length) % view.players.length };
      } else if (source !== seat) {
        motions[id] = { kind: "swap", order: Math.min(index, 4), from: `hand:${source}`, afterDiscard: true };
      } else if (old && !before.some(card => card.id === id)) {
        motions[id] = { kind: "draw", order: Math.max(0, index - before.length), afterDiscard: true };
      }
      return card ? { id, card }
        : { id, hidden: true };
    });
  });
  return { round: view.round, serial, logLength: view.log.length, mapping, hands, discard, motions };
}
