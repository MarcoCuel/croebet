import { z } from "zod";
import { gameSlugSchema } from "./games.js";

export const rankingQuerySchema = z.object({
  category: z.enum(["wins", "richest", "losers", "flip7s", "spyfall-points", "spyfall-wins"]).default("wins"),
  period: z.enum(["month", "all"]).default("month"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  game: gameSlugSchema.optional(),
});
export const rankingEntrySchema = z.object({
  userId: z.uuid(), username: z.string(), displayName: z.string(), avatarUrl: z.string().nullable(), equippedHatUrl: z.string().optional(),
  position: z.number().int().positive(), value: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  games: z.number().int().nonnegative(),
});
export const rankingSchema = z.object({
  category: rankingQuerySchema.shape.category, period: rankingQuerySchema.shape.period,
  page: z.number().int().positive(), hasMore: z.boolean(),
  items: z.array(rankingEntrySchema), own: rankingEntrySchema.nullable(),
}).refine(({ category, items, own }) => category === "richest" || (items.every(entry => entry.value >= 0) && (!own || own.value >= 0)));
export type RankingQuery = z.infer<typeof rankingQuerySchema>;
export type Ranking = z.infer<typeof rankingSchema>;

export function isSpyfallRanking(category: RankingQuery["category"]) {
  return category === "spyfall-points" || category === "spyfall-wins";
}
