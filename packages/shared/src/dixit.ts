import { z } from "zod";

export const dixitMaxCards = 240;
export const dixitTargetScore = 30;
export const dixitHandSize = (players: number) => players === 3 ? 7 : 6;
export const dixitRoundCards = (players: number) => players === 3 ? 5 : players;
export const dixitMinimumCards = (players: number) => players * dixitHandSize(players) + dixitRoundCards(players);

const index = z.number().int().nonnegative();
const seat = index.max(5);
const alt = z.string().trim().max(240);
const deckCard = z.object({ mediaId: z.uuid(), alt }).strict();
const cards = z.array(deckCard).max(dixitMaxCards).refine(
  items => new Set(items.map(item => item.mediaId)).size === items.length,
  "Cada imagem pode aparecer apenas uma vez no baralho.",
);
export const dixitDeckSnapshotSchema = z.object({ version: index.positive(), cards }).strict();
export const dixitDeckWriteSchema = z.object({
  revision: index, cards, publish: z.boolean(),
  replacements: z.array(z.object({ previousId: z.uuid(), mediaId: z.uuid() }).strict()).max(dixitMaxCards).optional(),
}).strict();
export const dixitDeckEditorSchema = z.object({
  revision: index,
  publishedVersion: index,
  publishedRevision: index,
  publishedCount: index,
  cards: z.array(deckCard.extend({ name: z.string(), width: index.positive(), height: index.positive(), available: z.boolean() })),
}).strict();

const card = deckCard.extend({ slot: index });
export const dixitTableSchema = z.object({
  storyteller: seat,
  nextStoryteller: seat.optional(),
  clue: z.string(),
  submittedClueCard: card.optional(),
  hand: z.array(card),
  gallery: z.array(card.extend({ own: z.literal(true).optional(), author: seat.optional(), voters: z.array(seat).optional() })),
  ready: z.array(seat),
  ownVote: index.nullable(),
  gains: z.array(z.object({ base: index, bonus: index })),
}).strict();
export type DixitTable = z.infer<typeof dixitTableSchema>;
