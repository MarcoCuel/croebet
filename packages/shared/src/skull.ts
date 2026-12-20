import { z } from "zod";
export const skullCardSchema = z.enum(["flower", "skull"]);
export type SkullCard = z.infer<typeof skullCardSchema>;
const skullOptions = z.object({ mode: z.literal("skull"), brutal: z.literal(false).default(false) }).strict();
// Read existing rooms/preferences while discarding their obsolete duration.
export const skullOptionsSchema = z.union([
  skullOptions,
  skullOptions.extend({ turnSeconds: z.enum(["15", "30", "60"]) }).transform(({ mode, brutal }) => ({ mode, brutal })),
]);
export const skullTableSchema = z.object({
  starter: z.number().int().nonnegative(),
  bid: z.number().int().nonnegative(),
  challenger: z.number().int().nullable(),
  progress: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  ownHand: z.array(skullCardSchema),
  ownStack: z.array(skullCardSchema),
  seats: z.array(z.object({ count: z.number().int().nonnegative(), remaining: z.number().int().nonnegative(), passed: z.boolean(), bid: z.number().int().nonnegative().default(0), revealed: z.array(skullCardSchema) })),
});
