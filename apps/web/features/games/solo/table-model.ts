import { soloCardPoints, soloColors, type SoloView, type SoloCard } from "@croebet/shared";

type VisualCard = { id: string; hidden?: boolean; card?: SoloCard };

export type SoloTableState = {
  round: number;
  serial: number;
  mapping: Record<string, string>;
  logLength: number;
  hands: VisualCard[][];
  discard: VisualCard[];
  motions: Record<string, { kind: "deal" | "draw" | "discard" | "swap" | "shuffle"; order: number; seat?: number; from?: number }>;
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
  const previousCards = new Set(old?.hands.flatMap(hand => hand.map(card => card.id)));
  let drawOrder = 0;
  const discard = view.discard.map((card, index): VisualCard => {
    const known = old?.mapping[card.id];
    const played = old && move && ["play", "swap", "rotate"].includes(move.kind)
      && index === view.discard.length - 1 && old.discard.at(-1)?.card?.id !== card.id;
    const candidate = played && old.hands[move.seat].findLast(item => item.hidden);
    const id = known ?? (candidate ? candidate.id : card.id);
    used.add(id);
    mapping[card.id] = id;
    if (played) motions[id] = { kind: "discard", order: 0, from: move.seat };
    if (!old && move?.kind === "deal" && index === view.discard.length - 1) motions[id] = { kind: "deal", order: Math.max(...view.players.map(player => player.handCount)) * view.players.length };
    return { id, card };
  });
  if (old?.discard.some(item => item.card && !mapping[item.card.id])) {
    motions.shuffle = { kind: "shuffle", order: 0 };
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
    const knownIds = new Set(player.hand?.map(card => old?.mapping[card.id]).filter(id => id && previousCards.has(id)));
    const candidates = before.filter(card => !used.has(card.id) && !knownIds.has(card.id));
    return Array.from({ length: player.handCount }, (_, index): VisualCard => {
      const card = player.hand?.[index];
      const known = card && old?.mapping[card.id];
      const candidate = known && knownIds.has(known) ? known
        : (!card || candidates[0]?.hidden ? candidates.shift()?.id : undefined);
      const id = candidate || card?.id || `hidden:${view.round}:${seat}:${serial}:${index}`;
      used.add(id);
      if (card) mapping[card.id] = id;

      if (newRound || (!old && move?.kind === "deal")) {
        motions[id] = { kind: "deal", seat, order: index * view.players.length + (seat - view.turn + view.players.length) % view.players.length };
      } else if (old && !previousCards.has(id)) {
        motions[id] = { kind: "draw", seat, order: drawOrder++, ...(source !== seat && { from: source }) };
      } else if (source !== seat) {
        motions[id] = { kind: "swap", seat, from: source, order: 0 };
      }
      return card ? { id, card }
        : { id, hidden: true };
    });
  });
  return { round: view.round, serial, logLength: view.log.length, mapping, hands, discard, motions };
}
