import { z } from "zod";

const integer = z.number().int().safe();
export const sextouMaxPlayers = 10;
export const sextouShortMaxPlayers = 4;
export const sextouSeatSchema = integer.min(0).max(sextouMaxPlayers - 1);
export const sextouDeckSize = 104;
export const sextouHandSize = 10;
export const sextouRows = 4;
/** The sixth card of a row pays for the five already there. */
export const sextouRowLimit = 5;
export const sextouCardSchema = integer.min(1).max(sextouDeckSize);

/** `p` ends on the round someone reaches that many bills; `r` plays a fixed number of rounds. */
export const sextouEnds = ["p66", "p33", "r1", "r3", "r5"] as const;
export const sextouSeconds = ["10", "20", "30", "45"] as const;
export const sextouOptionsSchema = z.object({
  mode: z.literal("sextou"),
  end: z.enum(sextouEnds).default("p66"),
  seconds: z.enum(sextouSeconds).default("20"),
  /** Uses only the cards that will be dealt, so everything unseen is in someone's hand. */
  short: z.boolean().default(false),
}).strict();
export type SextouOptions = z.infer<typeof sextouOptionsSchema>;

export const sextouPlayerLimit = (options: unknown) =>
  sextouOptionsSchema.parse(options).short ? sextouShortMaxPlayers : sextouMaxPlayers;
export const sextouTopCard = (options: SextouOptions, players: number) =>
  options.short ? players * sextouHandSize + sextouRows : sextouDeckSize;

export function sextouEndLabel(end: SextouOptions["end"]) {
  const amount = Number(end.slice(1));
  return end.startsWith("p") ? `${amount} contas` : amount === 1 ? "1 rodada" : `${amount} rodadas`;
}

/** Bills charged by a card. */
export function sextouCost(card: number): 1 | 2 | 3 | 5 | 7 {
  if (card === 55) return 7;
  if (card % 11 === 0) return 5;
  if (card % 10 === 0) return 3;
  return card % 5 === 0 ? 2 : 1;
}
export const sextouRowCost = (row: readonly number[]) => row.reduce((total, card) => total + sextouCost(card), 0);

/** Row whose last card is lower than and closest to the played one, or null when it fits none. */
export function sextouTargetRow(rows: readonly (readonly number[])[], card: number): number | null {
  let best: number | null = null;
  rows.forEach((row, index) => {
    const last = row[row.length - 1];
    if (last < card && (best === null || last > rows[best][rows[best].length - 1])) best = index;
  });
  return best;
}

const turn = { seat: sextouSeatSchema, round: integer.positive(), turn: integer.min(1).max(sextouHandSize) };
export const sextouActionSchema = z.discriminatedUnion("type", [
  /** Without `confirm` the card is only marked, and still counts if the time runs out. */
  z.object({ type: z.literal("sextou-choose"), ...turn, card: sextouCardSchema, confirm: z.boolean() }).strict(),
  z.object({ type: z.literal("sextou-pay"), ...turn, row: integer.min(0).max(sextouRows - 1) }).strict(),
  z.object({ type: z.literal("sextou-ready"), ...turn }).strict(),
]);
export type SextouAction = z.infer<typeof sextouActionSchema>;

export const sextouPlaySchema = z.object({
  seat: sextouSeatSchema, card: sextouCardSchema,
  /** Null until the card reaches the table. */
  row: integer.min(0).max(sextouRows - 1).nullable(),
  paid: integer.min(0),
  /** The card was lower than every row, so the player chose which one to pay. */
  low: z.boolean(),
}).strict();
export type SextouPlay = z.infer<typeof sextouPlaySchema>;

export const sextouViewSchema = z.object({
  game: z.literal("sextou"),
  phase: z.enum(["choose", "reveal", "resolve", "pay", "summary", "over"]),
  end: z.enum(sextouEnds), short: z.boolean(),
  round: integer.positive(), turn: integer.min(1).max(sextouHandSize),
  rows: z.array(z.array(sextouCardSchema).min(1).max(sextouRowLimit)).length(sextouRows),
  /** Cards of the turn being resolved, lowest first. While choosing, the previous turn. */
  plays: z.array(sextouPlaySchema).max(sextouMaxPlayers),
  /** Position in `plays` of the card on its way to the table. */
  active: integer.min(0).nullable(),
  players: z.array(z.object({
    name: z.string(), kind: z.enum(["human", "normal"]),
    score: integer.min(0), roundScore: integer.min(0), cards: integer.min(0).max(sextouHandSize), done: z.boolean(),
  }).strict()).min(2).max(sextouMaxPlayers),
  /** Only the viewer receives their own hand and marked card. */
  hand: z.array(sextouCardSchema).max(sextouHandSize),
  pick: sextouCardSchema.nullable(),
  timer: z.object({ deadline: integer.nullable(), duration: integer.min(0), serverNow: integer }).strict(),
  history: z.array(z.array(integer.min(0))),
  winners: z.array(sextouSeatSchema),
  log: z.array(z.string()),
}).strict();
export type SextouView = z.infer<typeof sextouViewSchema>;
