import { z } from "zod";

export const codenamesTeamSchema = z.enum(["secondary", "brand"]);
export const codenamesIdentitySchema = z.enum(["secondary", "brand", "neutral", "assassin"]);
export const codenamesMasterSlotsSchema = z.number().int().min(1).max(6);
export const codenamesGuessSecondsSchema = z.number().int().min(15).max(600).nullable();
export const codenamesOptionsSchema = z.object({
  mode: z.literal("codenames"),
  name: z.string().trim().min(1).max(50),
  masterSlots: codenamesMasterSlotsSchema.optional(),
  masterChoices: z.array(z.uuid()).max(12).optional(),
  teamChoices: z.record(z.uuid(), codenamesTeamSchema.nullable()).optional(),
}).strict();
const seat = z.number().int().nonnegative();
const cell = z.number().int().min(0).max(24);
const turn = z.number().int().positive();
const game = z.literal("codenames");

export function cleanWord(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").replace(/\s*-\s*/gu, "-");
}
export function normalizeWord(value: string) {
  return cleanWord(value).toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");
}

export const communityWordSchema = z.string().max(120).transform(cleanWord)
  .pipe(z.string().min(2).max(28).regex(/^\p{L}[\p{L}\p{M}]*(?:[ -]\p{L}[\p{L}\p{M}]*)*$/u, "Use palavras em português, com espaços ou hífens."));
export const clueWordSchema = z.string().max(80).transform(cleanWord)
  .pipe(z.string().min(1).max(24).regex(/^\p{L}[\p{L}\p{M}]*(?:-\p{L}[\p{L}\p{M}]*)*$/u, "A pista deve ter uma palavra."));
export const clueQuantitySchema = z.union([z.number().int().min(0).max(9), z.literal("unlimited")]);
export const codenamesClueSchema = z.object({ word: clueWordSchema, quantity: clueQuantitySchema }).strict();
export const codenamesActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("word-team"), game, team: codenamesTeamSchema.nullable() }).strict(),
  z.object({ type: z.literal("word-master"), game, claim: z.boolean() }).strict(),
  z.object({ type: z.literal("word-clue"), game, turn, clue: codenamesClueSchema }).strict(),
  z.object({ type: z.literal("word-signal"), game, turn, cell }).strict(),
  z.object({ type: z.literal("word-guess"), game, turn, guess: seat, cell }).strict(),
  z.object({ type: z.literal("word-pass"), game, turn, guess: seat }).strict(),
]);
export const codenamesEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("start"), team: codenamesTeamSchema }),
  z.object({ kind: z.literal("join"), seat }),
  z.object({ kind: z.literal("leave"), seat }),
  z.object({ kind: z.literal("team"), seat, team: codenamesTeamSchema.nullable() }),
  z.object({ kind: z.literal("master"), seat, claim: z.boolean() }),
  z.object({ kind: z.literal("clue"), seat, clue: codenamesClueSchema }),
  z.object({ kind: z.literal("reveal"), seat, word: communityWordSchema, identity: codenamesIdentitySchema, team: codenamesTeamSchema }),
  z.object({ kind: z.literal("turn"), team: codenamesTeamSchema }),
  z.object({ kind: z.literal("win"), team: codenamesTeamSchema }),
]);
export const codenamesPlayerSchema = z.object({
  name: z.string(), team: codenamesTeamSchema.nullable(), present: z.boolean(), master: z.boolean(),
}).strict();
export const codenamesViewSchema = z.object({
  game, round: turn, team: codenamesTeamSchema, phase: z.enum(["clue", "guess", "finished"]),
  masterSlots: codenamesMasterSlotsSchema, winner: codenamesTeamSchema.nullable(),
  remaining: z.object({ secondary: seat, brand: seat }),
  clue: codenamesClueSchema.nullable(), guesses: seat, limit: seat.nullable(),
  guessSeconds: codenamesGuessSecondsSchema.default(null),
  guessDeadline: z.number().int().positive().nullable().default(null),
  players: z.array(codenamesPlayerSchema),
  cards: z.array(z.object({
    word: communityWordSchema, revealed: z.boolean(), identity: codenamesIdentitySchema.nullable(), signals: z.array(seat),
  }).strict()).length(25),
  history: z.array(codenamesEventSchema).max(100),
  viewer: z.object({ seat, exposed: z.boolean() }).strict().nullable(),
}).strict();

export const wordBankSettingsSchema = z.object({ minimumVotes: z.number().int().min(1).max(10000), approvalPercent: z.number().int().min(50).max(100) }).strict();
export const wordBankQuerySchema = z.object({ status: z.enum(["all", "active", "inactive", "pending", "approved", "rejected", "moderated"]).default("all"), q: z.string().trim().max(80).default(""), mine: z.enum(["0", "1"]).default("0"), offset: z.coerce.number().int().min(0).max(1000000).default(0) }).strict();
export const bankWordSchema = z.object({ id: z.uuid(), word: communityWordSchema, active: z.boolean() }).strict();
export const wordSuggestionKindSchema = z.enum(["add", "remove"]);
export const wordSuggestionStatusSchema = z.enum(["pending", "approved", "rejected", "moderated"]);
export const wordVoteSchema = z.union([z.literal(1), z.literal(-1), z.literal(0)]);
export const wordSuggestionSchema = z.object({
  id: z.uuid(), word: z.string(), kind: wordSuggestionKindSchema, status: wordSuggestionStatusSchema,
  author: z.string().nullable(), authorName: z.string().nullable().optional(), authorAvatarUrl: z.string().nullable().optional(), equippedHatUrl: z.string().optional(), createdAt: z.iso.datetime(), positive: seat, negative: seat, vote: wordVoteSchema, mine: z.boolean(),
}).strict();
export const wordBankPageSchema = z.object({
  totals: z.object({ words: z.number().int().nonnegative(), suggestions: z.number().int().nonnegative(), mine: z.number().int().nonnegative() }).optional(),
  words: z.array(bankWordSchema), suggestions: z.array(wordSuggestionSchema), more: z.boolean(), moreSuggestions: z.boolean(), settings: wordBankSettingsSchema,
}).strict();
export const wordSuggestionInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), word: communityWordSchema }).strict(),
  z.object({ kind: z.literal("remove"), wordId: z.uuid() }).strict(),
]);
export const wordModerationSchema = z.enum(["approved", "rejected", "moderated"]);
export const wordAdminInputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("import"), words: z.array(communityWordSchema).min(1).max(1000) }).strict(),
  z.object({ type: z.literal("edit"), id: z.uuid(), word: communityWordSchema, active: z.boolean() }).strict(),
  z.object({ type: z.literal("moderate"), id: z.uuid(), status: wordModerationSchema }).strict(),
  z.object({ type: z.literal("settings"), settings: wordBankSettingsSchema }).strict(),
]);
export const wordVoteListSchema = z.array(z.object({ username: z.string(), vote: z.union([z.literal(1), z.literal(-1)]) }).strict());

export type CodenamesView = z.infer<typeof codenamesViewSchema>;
export type CodenamesTeam = z.infer<typeof codenamesTeamSchema>;
export type CodenamesAction = z.infer<typeof codenamesActionSchema>;
export type CodenamesEvent = z.infer<typeof codenamesEventSchema>;
