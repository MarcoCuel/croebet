import { z } from "zod";

export const spyfallModes = ["spyfall1", "spyfall2"] as const;
export const spyfallRounds = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;
export const spyfallTimers = ["auto", "3", "4", "5", "6", "7", "8", "9", "10", "12", "15"] as const;

export const spyfallOptionsSchema = z.object({
  mode: z.enum(spyfallModes),
  spyCount: z.enum(["auto", "one", "two"]).default("auto"),
  knownSpies: z.boolean().default(false),
  roleplay: z.boolean().default(false),
  pack: z.enum(["standard", "combined", "classic"]).default("standard"),
  rounds: z.enum(spyfallRounds).default("5"),
  minutes: z.enum(spyfallTimers).default("auto"),
}).strict().refine(options => options.mode !== "spyfall1" || (options.spyCount !== "two" && !options.knownSpies), {
  message: "O modo Clássico usa um único espião.",
}).refine(options => options.pack === "standard" || (options.mode === "spyfall1" ? options.pack === "combined" : options.pack === "classic"), {
  message: "Escolha um baralho compatível com o modo.",
});
export type SpyfallOptions = z.infer<typeof spyfallOptionsSchema>;

export const spyfallSeatSchema = z.number().int().min(0).max(11);
const seat = spyfallSeatSchema;
export const spyfallLocationSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  scene: z.enum(["city", "nature", "stage", "workshop", "journey", "night"]),
}).strict();
export type SpyfallLocation = z.infer<typeof spyfallLocationSchema>;

const target = seat;
const text = z.string().trim().min(1).max(240).regex(/^[^\u0000-\u001f\u007f]+$/u);
export const spyfallActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("spyfall-ask"), seat, target, text }).strict(),
  z.object({ type: z.literal("spyfall-answer"), seat, text }).strict(),
  z.object({ type: z.literal("spyfall-accuse"), seat, target }).strict(),
  z.object({ type: z.literal("spyfall-discuss"), seat, text }).strict(),
  z.object({ type: z.literal("spyfall-pass"), seat }).strict(),
  z.object({ type: z.literal("spyfall-vote"), seat, approve: z.boolean() }).strict(),
  z.object({ type: z.literal("spyfall-reveal"), seat }).strict(),
  z.object({ type: z.literal("spyfall-guess"), seat, locationId: spyfallLocationSchema.shape.id }).strict(),
]);
export type SpyfallAction = z.infer<typeof spyfallActionSchema>;

export const spyfallPlayerSchema = z.object({
  name: z.string(),
  kind: z.enum(["human", "normal"]),
  points: z.number().int().nonnegative(),
}).strict();
export const spyfallQuestionSchema = z.object({ from: seat, to: seat, text }).strict();
export const spyfallReasonSchema = z.enum(["uncaught", "spy-accused", "civilian-accused", "correct-guess", "wrong-guess"]);
export const spyfallLogSchema = z.object({ seat: seat.nullable(), text: z.string() }).strict();
export const spyfallCardSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("spy"), partner: seat.nullable() }).strict(),
  z.object({ kind: z.literal("civilian"), location: spyfallLocationSchema, role: z.string() }).strict(),
]);
export const spyfallPhaseSchema = z.enum(["playing", "discussion", "nomination", "vote", "guess", "summary", "over"]);
const recap = z.object({
  reason: spyfallReasonSchema,
  points: z.array(z.number().int().nonnegative()),
  reveal: z.object({
    location: spyfallLocationSchema,
    spies: z.array(seat).min(1).max(2),
    roles: z.array(z.string().nullable()),
    guesses: z.array(z.object({ seat, location: spyfallLocationSchema.nullable() }).strict()),
  }).strict().nullable(),
}).strict();

export const spyfallViewSchema = z.object({
  game: z.literal("spyfall"),
  mode: z.enum(spyfallModes),
  round: z.number().int().positive(),
  rounds: z.number().int().positive(),
  roleplay: z.boolean(),
  spyCount: z.union([z.literal(1), z.literal(2)]),
  phase: spyfallPhaseSchema,
  dealer: seat,
  turn: seat,
  deadline: z.number().int().nonnegative().nullable(),
  players: z.array(spyfallPlayerSchema).min(3).max(12),
  locations: z.array(spyfallLocationSchema),
  card: spyfallCardSchema.nullable(),
  log: z.array(spyfallLogSchema),
  question: spyfallQuestionSchema.nullable(),
  vote: z.object({ suspect: seat, by: seat.nullable(), final: z.boolean(), cast: z.number().int().nonnegative(), required: z.number().int().positive() }).strict().nullable(),
  guesser: seat.nullable(),
  previousGuess: spyfallLocationSchema.nullable(),
  nomination: seat.nullable(),
  recap: recap.nullable(),
  winners: z.array(seat),
  askTargets: z.array(seat),
  accuseTargets: z.array(seat),
  legalActions: z.array(z.enum(["spyfall-ask", "spyfall-answer", "spyfall-accuse", "spyfall-discuss", "spyfall-pass", "spyfall-vote", "spyfall-reveal", "spyfall-guess"])),
}).strict();

export type SpyfallView = z.infer<typeof spyfallViewSchema>;
