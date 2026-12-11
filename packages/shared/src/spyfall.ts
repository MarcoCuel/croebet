import { z } from "zod";
import { iconNameSchema } from "./icons.js";

const noNullCharacter = (value: string) => !value.includes("\0");
export const spyfallLocationCardSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, "Informe o nome do local.").max(80).refine(noNullCharacter, "Nome inválido."),
  icon: iconNameSchema,
  imageUrl: z.string().regex(/^\/(?:games\/spyfall\/[0-9a-z-]+|api\/v1\/media\/[0-9a-f-]{36})\.webp$/).nullable(),
});

const locationFields = spyfallLocationCardSchema.omit({ id: true, icon: true }).extend({
  identities: z.array(z.string().trim().min(1).max(80).refine(noNullCharacter, "Identidade inválida.")).min(1, "Adicione pelo menos uma identidade.").max(24)
    .refine(items => new Set(items.map(item => item.toLowerCase())).size === items.length, "Cada identidade deve ser única."),
  active: z.boolean(),
}).strict();
const version = z.number().int().positive();
const locationKey = { id: z.uuid(), version };
export const spyfallLocationEditorSchema = z.array(locationFields.extend(locationKey));
export const spyfallLocationImportMaxBytes = 1048576;
export const spyfallLocationImportSchema = z.array(locationFields.extend({
  imageUrl: locationFields.shape.imageUrl.default(null),
  active: locationFields.shape.active.default(true),
}));
export const spyfallLocationImportResultSchema = z.object({
  locations: spyfallLocationEditorSchema,
  imported: z.array(z.string()),
  ignored: z.array(z.string()),
  errors: z.array(z.object({ name: z.string(), message: z.string() })),
});
export const spyfallLocationWriteSchema = z.discriminatedUnion("action", [
  locationFields.extend({ action: z.literal("create") }),
  locationFields.extend({ action: z.literal("update"), ...locationKey }),
  z.object({ action: z.literal("delete"), ...locationKey }).strict(),
]);
export type SpyfallLocationCard = z.infer<typeof spyfallLocationCardSchema>;
export type SpyfallLocationEditor = z.infer<typeof spyfallLocationEditorSchema>;
export type SpyfallLocationImport = z.infer<typeof spyfallLocationImportSchema>;
export type SpyfallLocationImportResult = z.infer<typeof spyfallLocationImportResultSchema>;

export const spyfallTableRulesVersion = 5;
export const spyfallTableOptionsSchema = z.object({
  mode: z.enum(["investigation", "investigation-expanded"]),
  minutes: z.enum(["3", "5", "8", "10", "15"]).default("8"),
}).strict();

export const spyfallSeatSchema = z.number().int().min(0).max(11);
export const spyfallTableActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("spyfall-control"), control: z.enum(["start-timer", "pause-timer", "resume-timer", "cancel"]) }).strict(),
  z.object({ type: z.literal("spyfall-accuse"), seat: spyfallSeatSchema, target: spyfallSeatSchema }).strict(),
  z.object({ type: z.literal("spyfall-vote"), seat: spyfallSeatSchema, ballot: z.uuid(), yes: z.boolean() }).strict(),
  z.object({ type: z.literal("spyfall-reveal-spy"), seat: spyfallSeatSchema }).strict(),
  z.object({ type: z.literal("spyfall-guess"), seat: spyfallSeatSchema, location: z.number().int().nonnegative() }).strict(),
  z.object({ type: z.literal("spyfall-transfer"), target: spyfallSeatSchema }).strict(),
]);

export const spyfallIdentitySchema = z.discriminatedUnion("spy", [
  z.object({ spy: z.literal(true), seat: spyfallSeatSchema }).strict(),
  z.object({ spy: z.literal(false), seat: spyfallSeatSchema, location: z.string(), role: z.string() }).strict(),
]);
export const spyfallResultSchema = z.object({
  location: z.string(),
  roles: z.array(z.string().nullable()).min(3).max(12),
  winner: z.enum(["agents", "spies"]).nullable(),
  reason: z.enum(["all-spies-out", "correct-guess", "civilian-convicted", "time", "canceled"]),
  points: z.array(z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4)])).min(3).max(12).optional(),
}).strict();

export const spyfallTableViewSchema = z.object({
  game: z.literal("spyfall"),
  phase: z.enum(["playing", "over", "canceled"]),
  round: z.literal(1),
  winners: z.array(spyfallSeatSchema),
  players: z.array(z.object({
    name: z.string(), kind: z.literal("human"), eliminated: z.boolean(),
  }).strict()).min(3).max(12),
  locations: z.array(z.string()),
  locationCards: z.array(spyfallLocationCardSchema).optional(),
  clock: z.object({
    status: z.enum(["ready", "running", "paused", "stopped"]),
    remaining: z.number().int().nonnegative(),
    deadline: z.number().int().nullable(),
    duration: z.number().int().positive(),
    serverNow: z.number().int(),
  }).strict(),
  ballot: z.object({
    id: z.uuid(), target: spyfallSeatSchema, deadline: z.number().int(),
    submitted: z.number().int().nonnegative(), eligible: z.number().int().positive(),
  }).strict().nullable(),
  guessingSeat: spyfallSeatSchema.optional(),
  accuseAfter: z.number().int(),
  identity: spyfallIdentitySchema.nullable(),
  voted: z.boolean(),
  localSeats: z.array(spyfallSeatSchema).optional(),
  localVoted: z.array(spyfallSeatSchema).optional(),
  reveal: spyfallResultSchema.nullable(),
  log: z.array(z.string()),
}).strict();

export const spyfallLocalPlayerSchema = z.object({ commandId: z.uuid(), name: z.string().trim().min(1).max(40) }).strict();
export const spyfallLocalSeatSchema = z.object({ matchId: z.uuid(), seat: spyfallSeatSchema }).strict();
export const spyfallLocalCardSchema = z.object({ identity: spyfallIdentitySchema, voted: z.boolean() }).strict();

export type SpyfallTableAction = z.infer<typeof spyfallTableActionSchema>;
export type SpyfallTableView = z.infer<typeof spyfallTableViewSchema>;

export function spyfallMaxPlayers(mode: z.infer<typeof spyfallTableOptionsSchema>["mode"]) {
  return mode === "investigation-expanded" ? 12 : 8;
}
