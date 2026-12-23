import type { LoveView } from "@croebet/shared";

function kingChangedHand(before: LoveView, after: LoveView, seat: number) {
  const plays = after.history?.slice(before.history?.length ?? 0);
  if (plays?.length) {
    return plays.some(event => event.type === "play" && event.result === "swapped" &&
      (event.actor === seat || event.target === seat));
  }
  // Older views lack structured targets. A public King discard is ambiguous.
  return after.players.some((player, index) => player.discard.slice(before.players[index]?.discard.length ?? 0).includes(7));
}

/** Keep only already-authorized cards whose continued possession is public. */
export function retainLoveHand(previous: LoveView, frame: LoveView): LoveView {
  if (previous.round !== frame.round) return frame;
  return { ...frame, players: frame.players.map((player, seat) => {
    const old = previous.players[seat];
    if (player.hand !== null || !old?.hand || kingChangedHand(previous, frame, seat) || player.out) return player;
    const remaining = [...old.hand];
    for (const value of player.discard.slice(old.discard.length)) {
      const index = remaining.indexOf(value);
      if (index < 0) return player;
      remaining.splice(index, 1);
    }
    return remaining.length === player.handCount ? { ...player, hand: remaining } : player;
  }) };
}

/** A normal draw appends to the hand. Restore its unchanged first card from the
 * viewer's confirmed projection, never an opponent's card or a later draw. */
export function revealConfirmedLoveHand(frame: LoveView, confirmed: LoveView): LoveView {
  if (frame.round !== confirmed.round || frame.mode !== confirmed.mode || confirmed.phase !== "playing") return frame;
  return { ...frame, players: frame.players.map((player, seat) => {
    if ((frame.pending && frame.turn === seat) || (confirmed.pending && confirmed.turn === seat) ||
      kingChangedHand(frame, confirmed, seat)) return player;
    const last = confirmed.players[seat];
    if (player.hand !== null || player.out || last?.out || !last?.hand || player.handCount !== 1 || last.hand.length < 1 || last.hand.length > 2) return player;
    if (player.discard.length !== last.discard.length || player.discard.some((value, index) => value !== last.discard[index])) return player;
    return { ...player, hand: [last.hand[0]] };
  }) };
}
