import { z } from "zod";
import { ActionSchema, ResourcesSchema, ResourceSchema } from "./actions.js";
import type { Board } from "./board.js";

export type Resources = z.infer<typeof ResourcesSchema>;
export const RESOURCES = ResourceSchema.options;
export const RESOURCE_LABELS: Record<keyof Resources, string> = {
  wood: "Madeira",
  brick: "Tijolo",
  sheep: "Lã",
  wheat: "Trigo",
  ore: "Minério",
};
export const emptyResources = (): Resources => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });

export const COSTS = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  devCard: { sheep: 1, wheat: 1, ore: 1 },
} as const satisfies Record<string, Partial<Resources>>;

export const PIECE_LIMITS = { road: 15, settlement: 5, city: 4 } as const;
export const BANK_STOCK = 19;
export const WIN_POINTS = 10;
export const canAfford = (have: Resources, cost: Partial<Resources>) =>
  RESOURCES.every((resource) => have[resource] >= (cost[resource] ?? 0));

export const countSchema = z.number().int().nonnegative();
export const seedSchema = countSchema.max(0xffffffff);
export const seatSchema = countSchema.max(3);
export const slotSchema = z.enum(["0", "1", "2", "3"]);
export const kindSchema = z.enum(["human", "normal"]);
export const devCardSchema = z.enum(["knight", "victoryPoint", "roadBuilding", "yearOfPlenty", "monopoly"]);
export type DevCard = z.infer<typeof devCardSchema>;
export const buildingSchema = z.strictObject({ owner: slotSchema, kind: z.enum(["settlement", "city"]) });
export const diceSchema = z.tuple([countSchema.min(1).max(6), countSchema.min(1).max(6)]);
export const roadAwardSchema = z.strictObject({ owner: slotSchema.nullable(), length: countSchema });
export const armyAwardSchema = z.strictObject({ owner: slotSchema.nullable(), size: countSchema });
export const decisionSchema = z.strictObject({ seat: seatSchema, key: z.string() });
const continuation = z.enum(["roll", "main"]);
export const phaseSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("setup"), index: countSchema.max(7), step: z.enum(["settlement", "road"]), lastSettlement: z.string().nullable() }),
  z.strictObject({ type: z.literal("roll") }),
  z.strictObject({ type: z.literal("discard"), pending: z.record(z.string(), countSchema) }),
  z.strictObject({ type: z.literal("moveRobber"), then: continuation }),
  z.strictObject({ type: z.literal("steal"), candidates: z.array(z.string()).max(3), then: continuation }),
  z.strictObject({ type: z.literal("roadBuilding"), remaining: countSchema.max(2), then: continuation }),
  z.strictObject({ type: z.literal("main") }),
  z.strictObject({ type: z.literal("finished"), winner: z.string().nullable(), reason: z.enum(["walkover", "abandoned"]).optional() }),
]);
export const tradeSchema = z.strictObject({
  id: countSchema.positive(), from: slotSchema, give: ResourcesSchema, want: ResourcesSchema,
  to: z.array(z.string()).max(3), responses: z.record(z.string(), z.enum(["accept", "reject"])),
});
export type TradeOffer = { from: string } & Omit<z.infer<typeof tradeSchema>, "from">;

export const hexislandOptionsSchema = z.strictObject({ mode: z.literal("hexisland") });
export const hexislandActionSchema = z.strictObject({
  type: z.literal("hexisland-move"), move: ActionSchema, window: countSchema.optional(),
});
const playerViewSchema = z.strictObject({
  id: slotSchema, name: z.string(), kind: kindSchema,
  resources: ResourcesSchema.nullable(), resourceCount: countSchema, devCards: z.array(devCardSchema).nullable(),
  devCardsNew: z.array(devCardSchema).nullable(), devCardCount: countSchema, knightsPlayed: countSchema, publicPoints: countSchema,
});
const historyEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("dice"), player: seatSchema, dice: diceSchema }),
  z.strictObject({ type: z.literal("production"),
    gains: z.array(z.strictObject({ player: seatSchema, resources: ResourcesSchema })).max(4),
    blocked: z.array(ResourceSchema).max(5),
  }),
  z.strictObject({ type: z.literal("piece"), player: seatSchema, piece: z.enum(["road", "settlement", "city", "robber"]) }),
  z.strictObject({ type: z.literal("card"), player: seatSchema, card: devCardSchema.nullable() }),
  z.strictObject({ type: z.literal("bankTrade"), player: seatSchema, give: ResourceSchema, giveCount: countSchema, receive: ResourceSchema }),
  z.strictObject({ type: z.literal("turn"), player: seatSchema, number: countSchema.positive() }),
  z.strictObject({ type: z.literal("notice"), player: seatSchema, text: z.string().max(400) }),
]);
export type HexislandHistoryEvent = z.infer<typeof historyEventSchema>;
export const hexislandHistorySchema = z.array(z.union([z.string().max(400), historyEventSchema])).max(30);

export const hexislandViewSchema = z.strictObject({
  game: z.literal("hexisland"),
  boardSeed: seedSchema,
  players: z.array(playerViewSchema).min(2).max(4),
  turn: seatSchema, round: countSchema.positive(), phase: phaseSchema, dice: diceSchema.nullable(), robberHex: z.string(),
  bank: ResourcesSchema, devDeckCount: countSchema,
  buildings: z.record(z.string(), buildingSchema), roads: z.record(z.string(), slotSchema),
  longestRoad: roadAwardSchema, largestArmy: armyAwardSchema, devCardPlayed: z.boolean(),
  trade: tradeSchema.nullable(), discardWindow: countSchema, version: countSchema,
  viewer: slotSchema.nullable(), decision: decisionSchema.nullable(),
  winners: z.array(seatSchema).max(1), log: hexislandHistorySchema,
});
export type HexislandProjection = z.infer<typeof hexislandViewSchema>;
export type GameView = HexislandProjection & { board: Board };
export type PlayerView = z.infer<typeof playerViewSchema>;
export type BoardState = {
  board: Board;
  roads: Record<string, string>;
  buildings: Record<string, { owner: string; kind: "settlement" | "city" }>;
};
