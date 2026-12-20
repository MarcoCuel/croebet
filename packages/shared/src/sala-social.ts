import { z } from "zod";
import { skullTableSchema } from "./skull.js";
import { dixitTableSchema } from "./dixit.js";
export const socialIds = ["coup", "dixit", "secret-hitler", "skull"] as const;
export const socialIdSchema = z.enum(socialIds);
export type SocialId = z.infer<typeof socialIdSchema>;
export const coupActionLabels = {
  income: "Renda",
  aid: "Ajuda externa",
  coup: "Golpe",
  tax: "Imposto",
  steal: "Roubar",
  exchange: "Trocar",
  kill: "Assassinar",
} as const;

export const socialSettings = {
  skull: { min: 3, max: 6, title: "Skull", purpose: "Blefe com flores e caveiras. Complete dois desafios ou seja o último sobrevivente." },
  coup: {
    min: 2,
    max: 10,
    title: "Coup",
    purpose:
      "Seja a última família com influência. Você pode reivindicar uma função mesmo sem ter a carta.",
  },
  dixit: {
    min: 3,
    max: 6,
    title: "Dixit",
    purpose:
      "Dê uma pista que só parte da mesa consiga decifrar. Vote na imagem de quem contou a história.",
  },
  "secret-hitler": {
    min: 5,
    max: 10,
    title: "Secret Hitler",
    purpose:
      "Discuta as candidaturas, vote no governo e acompanhe as políticas. Sua condição de vitória depende do seu papel.",
  },
} as const;
export const socialOptionsSchema = z
  .object({
    mode: z.literal("social"),
    brutal: z.literal(false).default(false),
  })
  .strict();
export const coupReactionSecondsSchema = z.enum(["10", "15", "20", "30"]).default("15");
export const coupOptionsSchema = socialOptionsSchema.extend({
  reactionSeconds: coupReactionSecondsSchema,
  variantCards: z.boolean().default(false),
});
const coupCardVariantSchema = z.union([z.literal(2), z.literal(3), z.literal(4)]);
export const coupCardSchema = z.union([
  z.string(),
  z.object({ role: z.string(), variant: coupCardVariantSchema }),
]);
export type CoupCard = z.infer<typeof coupCardSchema>;
export function coupCardRole(card: CoupCard) {
  return typeof card === "string" ? card : card.role;
}
const seat = z.number().int().min(0).max(11);
export const coupReactionSchema = z.object({
  seat,
  kind: z.enum(["accept", "accept-block", "challenge", "challenge-block"]),
  timedOut: z.literal(true).optional(),
});
const coupPlaySchema = z.object({
  action: z.string(),
  actor: seat,
  target: seat.optional(),
  role: z.string().optional(),
  block: z.object({ seat, role: z.string() }).optional(),
});
export const coupCardEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("proof"), seat, role: z.string(), variant: coupCardVariantSchema.optional() }),
  z.object({ kind: z.literal("loss"), seat, count: z.literal(2).optional() }),
  z.object({ kind: z.literal("draw"), seat }),
  z.object({ kind: z.literal("return"), seat }),
]);
export const socialActionSchema = z
  .object({
    type: z.literal("social-choice"),
    game: socialIdSchema,
    seat,
    key: z.string().min(1).max(100),
    text: z.string().trim().min(1).max(180).optional(),
  })
  .strict();
export const choiceSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    art: z.number().int().min(0).max(83).optional(),
    input: z.string().optional(),
  })
  .strict();
export type Choice = z.infer<typeof choiceSchema>;
export type SocialAction = z.infer<typeof socialActionSchema>;
export const socialViewSchema = z
  .object({
    game: socialIdSchema,
    phase: z.string(),
    round: z.number().int().positive(),
    step: z.number().int().nonnegative(),
    turn: seat,
    winners: z.array(seat),
    log: z.array(z.string()),
    heading: z.string(),
    board: z.array(z.string()),
    images: z.array(z.number().int().min(0).max(83)),
    locations: z.array(z.string()),
    notes: z.array(z.string()),
    hand: z.array(z.number().int()),
    skull: skullTableSchema.optional(),
    dixit: dixitTableSchema.optional(),
    coup: z.object({
      deckCount: z.number().int().nonnegative(),
      ownHand: z.array(coupCardSchema),
      pending: coupPlaySchema.optional(),
      lastPlay: coupPlaySchema.extend({ reactions: z.array(coupReactionSchema) }).optional(),
      cardEvents: z.array(coupCardEventSchema).optional(),
      proofSlot: z.number().int().nonnegative().optional(),
      returnSlot: z.number().int().nonnegative().optional(),
      seats: z.array(z.object({
        coins: z.number().int().nonnegative(),
        hiddenCount: z.number().int().nonnegative(),
        revealed: z.array(coupCardSchema),
      })),
    }).optional(),
    choices: z.array(choiceSchema),
    deadline: z.number().nullable(),
    players: z.array(
      z.object({
        name: z.string(),
        kind: z.enum(["normal", "human"]),
        score: z.number().int(),
        placement: z.number().int().positive().optional(),
        active: z.boolean(),
        detail: z.string(),
      }),
    ),
  })
  .strict();
export type SocialView = z.infer<typeof socialViewSchema>;
