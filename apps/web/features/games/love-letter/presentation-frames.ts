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
