import { z } from "zod";

export const ResourceSchema = z.enum(["wood", "brick", "sheep", "wheat", "ore"]);
const axial = "-?[0-9],-?[0-9]";
const hexId = z.string().regex(new RegExp(`^${axial}$`));
const edgeId = z.string().regex(new RegExp(`^${axial}\\|${axial}$`));
const vertexId = z.string().regex(new RegExp(`^${axial}\\|${axial}\\|${axial}$`));
const playerId = z.string().regex(/^[0-3]$/);
const n = z.number().int().min(0).max(99).default(0);
export const ResourcesSchema = z.object({ wood: n, brick: n, sheep: n, wheat: n, ore: n });

export const ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("rollDice") }),
  z.strictObject({ type: z.literal("buildRoad"), edge: edgeId }),
  z.strictObject({ type: z.literal("buildSettlement"), vertex: vertexId }),
  z.strictObject({ type: z.literal("buildCity"), vertex: vertexId }),
  z.strictObject({ type: z.literal("discard"), resources: ResourcesSchema }),
  z.strictObject({ type: z.literal("moveRobber"), hex: hexId }),
  z.strictObject({ type: z.literal("steal"), victim: playerId }),
  z.strictObject({ type: z.literal("bankTrade"), give: ResourceSchema, receive: ResourceSchema }),
  z.strictObject({ type: z.literal("buyDevCard") }),
  z.strictObject({ type: z.literal("playKnight") }),
  z.strictObject({ type: z.literal("playRoadBuilding") }),
  z.strictObject({ type: z.literal("playYearOfPlenty"), resources: z.tuple([ResourceSchema, ResourceSchema]) }),
  z.strictObject({ type: z.literal("playMonopoly"), resource: ResourceSchema }),
  z.strictObject({
    type: z.literal("offerTrade"),
    give: ResourcesSchema,
    want: ResourcesSchema,
    to: z.array(playerId).max(3).optional(),
  }),
  z.strictObject({ type: z.literal("respondTrade"), accept: z.boolean() }),
  z.strictObject({ type: z.literal("confirmTrade"), with: playerId }),
  z.strictObject({ type: z.literal("cancelTrade") }),
  z.strictObject({ type: z.literal("endTurn") }),
]);

/** O que o cliente envia. */
export type ActionInput = z.input<typeof ActionSchema>;
/** O que o motor recebe, já validado. */
export type Action = z.output<typeof ActionSchema>;
