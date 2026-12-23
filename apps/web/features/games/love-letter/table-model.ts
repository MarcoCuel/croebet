import type { LoveView } from "@croebet/shared";
import type { TableCardSnapshot } from "../table-2d/card-motion";
import type { CardMovement } from "../table-2d/motion";

type LoveTableState = {
  round: number;
  serial: number;
  turn: number;
  pending: boolean;
  logLength: number;
  hands: TableCardSnapshot[][];
  exposed: TableCardSnapshot[][];
  staging: TableCardSnapshot[];
  motions: Record<string, CardMovement>;
};

/** Reconcile only the public/private view supplied to this observer, never infer concealed values. */
export function loveTableState(view: LoveView, previous?: LoveTableState): LoveTableState {
  const newRound = !!previous && previous.round !== view.round;
  const serial = (previous?.serial ?? 0) + 1;
  if (previous?.round !== view.round) previous = undefined;
  const used = new Set<string>();
  const motions: LoveTableState["motions"] = {};
  const take = (value: number, candidates: TableCardSnapshot[], fallback: string, kind: "draw" | "discard") => {
    const match = candidates.find(card => card.value === value && !used.has(card.id))
      ?? candidates.find(card => !used.has(card.id) && (card.value === -1 || value === -1));
    const card = match ? { ...match, value } : { id: fallback, value };
    used.add(card.id);
    if (previous && !candidates.some(c => c.id === card.id)) motions[card.id] = { kind, order: 0 };
    return card;
  };
  // Public discards claim visual identities before reconciling the remaining hands.
  const exposed = view.players.map((player, seat) => player.discard.map((value, index) => {
    const old = previous?.exposed[seat][index];
    const card = old ?? take(value, previous?.hands[seat] ?? [], `discard:${view.round}:${seat}:${index}:${serial}`, "discard");
    used.add(card.id);
    if (!old && previous) motions[card.id] = { kind: "discard", order: index - previous.exposed[seat].length, from: `hand:${seat}` };
    return { ...card, hidden: false };
  }));
  // The public King action identifies the two seats; concealed values are never guessed.
  const swapped = new Map<number, number>();
  if (previous) for (const [source, player] of view.players.entries()) {
    const king = 7;
    if (player.discard.at(-1) !== king || player.discard.length === (previous.exposed[source]?.length ?? 0)) continue;
    const targets = view.players.flatMap((other, seat) => seat !== source && (view.log ?? []).slice(previous.logLength).includes(`${player.name} jogou ${king} em ${other.name}.`) ? [seat] : []);
    if (targets.length === 1) { swapped.set(source, targets[0]); swapped.set(targets[0], source); }
  }
  const returnSeat = previous?.pending ? previous.turn : undefined;
  const oldReturnHand = returnSeat === undefined ? [] : previous!.hands[returnSeat];
  const returnedCount = returnSeat === undefined ? 0 : oldReturnHand.length - view.players[returnSeat].handCount;
  const returnedCard = returnedCount === 1 && view.returnSlot !== undefined ? oldReturnHand[view.returnSlot] : undefined;
  if (returnedCard) used.add(returnedCard.id);
  const hands = view.players.map((player, seat) => {
    const values = player.hand ?? Array.from({ length: player.handCount }, () => -1);
    const oldHand = previous?.hands[seat] ?? [];
    const appended = !swapped.has(seat) && seat !== returnSeat &&
      player.discard.length === previous?.exposed[seat]?.length && values.length === oldHand.length + 1;
    // Draws append to the hand. Reserve the held prefix before matching the new
    // card, including identical values and a private face replacing a back.
    const held = appended ? oldHand.map((card, index) => {
      used.add(card.id);
      return { ...card, value: values[index], hidden: values[index] < 0 };
    }) : [];
    return values.map((value, index) => {
      if (held[index]) return held[index];
      const source = swapped.get(seat) ?? seat;
      const card = { ...take(value, previous?.hands[source] ?? [], `hand:${view.round}:${seat}:${serial}:${index}`, "draw"), hidden: value < 0 };
      if (source !== seat) motions[card.id] = { kind: "swap", order: 0, from: `hand:${source}` };
      if (newRound || (!previous && view.log?.length === 1)) {
        motions[card.id] = { kind: "deal", order: index * view.players.length + (seat - view.turn + view.players.length) % view.players.length };
      } else if (motions[card.id]?.kind === "draw") {
        motions[card.id].order = Math.max(0, index - (previous?.hands[seat]?.length ?? 0) + 1);
      }
      return card;
    });
  });
  if (returnedCount > 0) {
    // Public frames can animate the disappearing backs without knowing the chosen slots.
    const returned = returnedCard ? [returnedCard] : oldReturnHand.filter(card => !used.has(card.id));
    returned.slice(0, returnedCount).forEach((card, index) => {
      motions[card.id] = { kind: "collect", order: index };
    });
  }
  const staging = (view.inspection?.cards ?? []).flatMap(revealed => {
    const card = hands[revealed.seat]?.[0];
    if (!card) return [];
    if (!previous?.staging?.some(old => old.id === card.id)) motions[card.id] = { kind: "flip", order: 0 };
    return [{ ...card, value: revealed.value ?? -1, hidden: revealed.value === null,
      label: `${view.players[revealed.seat].name} · ${revealed.value === null ? "Carta oculta" : revealed.value}` }];
  });
  for (const card of previous?.staging ?? []) if (!staging.some(next => next.id === card.id) && hands.some(hand => hand.some(next => next.id === card.id))) {
    motions[card.id] = { kind: "flip", order: 0 };
  }
  return { hands, exposed, staging, round: view.round, turn: view.turn, pending: view.pending, logLength: view.log?.length ?? 0, serial, motions };
}
