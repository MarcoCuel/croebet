import { sextouCost, sextouRowCost, sextouRowLimit, sextouTargetRow } from "@croebet/shared";

export function cheapestRow(rows: number[][]) {
  return rows.reduce((best, row, index) => sextouRowCost(row) < sextouRowCost(rows[best]) ? index : best, 0);
}

/** Sees only its own hand and the table, like any other player. */
export function pickSextouBot(hand: number[], rows: number[][], players: number, topCard: number, random = Math.random) {
  let best = { risk: Infinity, card: hand[0] };
  for (const card of hand) {
    const target = sextouTargetRow(rows, card);
    let risk = sextouRowCost(rows[cheapestRow(rows)]) + 0.5;
    if (target !== null) {
      const row = rows[target], free = sextouRowLimit - row.length;
      // How many cards from other hands should land between this one and the end of the row.
      const between = (card - row[row.length - 1] - 1) * players / topCard;
      risk = free ? (sextouRowCost(row) + 2) * Math.min(1, between / free) * 0.6 : sextouRowCost(row);
    }
    // A little noise keeps bots from being predictable, and costly cards leave the hand first.
    risk += random() * 2 - sextouCost(card) * 0.1;
    if (risk < best.risk) best = { risk, card };
  }
  return best.card;
}
