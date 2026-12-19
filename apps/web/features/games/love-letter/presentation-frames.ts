import type { LoveView } from "@croebet/shared";

/** Keep only already-authorized cards whose continued possession is public. */
export function retainLoveHand(previous: LoveView, frame: LoveView): LoveView {
  if (previous.round !== frame.round) return frame;
  const king = frame.mode === "classic" ? 6 : 7;
  const swapped = frame.players.some((player, seat) => player.discard.slice(previous.players[seat]?.discard.length ?? 0).includes(king));
  return { ...frame, players: frame.players.map((player, seat) => {
    const old = previous.players[seat];
    if (player.hand !== null || !old?.hand || swapped || player.out) return player;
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
  if (frame.round !== confirmed.round || frame.mode !== confirmed.mode || confirmed.phase !== "playing" || frame.pending || confirmed.pending) return frame;
  const king = frame.mode === "classic" ? 6 : 7;
  if (confirmed.players.some((player, seat) => player.discard.slice(frame.players[seat]?.discard.length ?? 0).includes(king))) return frame;
  return { ...frame, players: frame.players.map((player, seat) => {
    const last = confirmed.players[seat];
    if (player.hand !== null || player.out || last?.out || !last?.hand || player.handCount !== 1 || last.hand.length < 1 || last.hand.length > 2) return player;
    if (player.discard.length !== last.discard.length || player.discard.some((value, index) => value !== last.discard[index])) return player;
    return { ...player, hand: [last.hand[0]] };
  }) };
}
