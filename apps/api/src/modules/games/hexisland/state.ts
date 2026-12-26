import { botDifficultySchema } from "@croebet/shared";
import { z } from "zod";
import {
  armyAwardSchema, countSchema, devCardSchema, diceSchema, hexislandHistorySchema, kindSchema, phaseSchema, ResourcesSchema,
  ResourceSchema, roadAwardSchema, seatSchema, seedSchema, slotSchema, type Board, type DevCard,
} from "@croebet/shared/hexisland";

export const DEV_DECK: Record<DevCard, number> = {
  knight: 14, victoryPoint: 5, roadBuilding: 2, yearOfPlenty: 2, monopoly: 2,
};

const point = z.strictObject({ x: z.number(), y: z.number() });
const port = z.union([ResourceSchema, z.literal("any")]);
const ids = z.array(z.string());
const links = z.tuple([z.string(), z.string()]);
const boardSchema = z.strictObject({
  seed: seedSchema,
  hexes: z.record(z.string(), z.strictObject({
    id: z.string(), q: z.number().int(), r: z.number().int(), terrain: z.union([ResourceSchema, z.literal("desert")]),
    token: countSchema.min(2).max(12).nullable(),
  })),
  vertices: z.record(z.string(), z.strictObject({
    id: z.string(), hexes: ids, edges: ids, neighbors: ids, port: port.nullable(), point,
  })),
  edges: z.record(z.string(), z.strictObject({ id: z.string(), vertices: links, hexes: ids, point })),
  ports: z.array(z.strictObject({ type: port, edge: z.string(), vertices: links })),
  robberHex: z.string(),
}) satisfies z.ZodType<Board>;

const playerSchema = z.strictObject({
  id: slotSchema, name: z.string(), resources: ResourcesSchema,
  devCards: z.array(devCardSchema), devCardsNew: z.array(devCardSchema), knightsPlayed: countSchema,
});
const stateSchema = z.strictObject({
  board: boardSchema,
  players: z.array(playerSchema).min(2).max(4),
  turn: seatSchema,
  turnNumber: countSchema,
  turnOrder: z.array(seatSchema).min(2).max(4),
  phase: phaseSchema,
  dice: diceSchema.nullable(),
  robberHex: z.string(),
  bank: ResourcesSchema,
  devDeck: z.array(devCardSchema),
  buildings: z.record(z.string(), z.strictObject({ owner: z.string(), kind: z.enum(["settlement", "city"]) })),
  roads: z.record(z.string(), z.string()),
  longestRoad: roadAwardSchema.extend({ owner: z.string().nullable() }),
  largestArmy: armyAwardSchema.extend({ owner: z.string().nullable() }),
  devCardPlayed: z.boolean(),
  trade: z.strictObject({
    id: countSchema.positive(), from: z.string(), give: ResourcesSchema, want: ResourcesSchema,
    to: ids, responses: z.record(z.string(), z.enum(["accept", "reject"])),
  }).nullable(),
  tradeSeq: countSchema,
  privateSeed: seedSchema,
  rngCursor: countSchema,
  version: countSchema,
});
const matchSchema = z.strictObject({
  game: stateSchema,
  kinds: z.array(kindSchema).min(2).max(4),
  difficulties: z.array(botDifficultySchema.nullable()).min(2).max(4).optional(),
  discardWindow: countSchema,
  botMovesInTurn: countSchema,
  log: hexislandHistorySchema,
}).refine(({ game, kinds, difficulties }) =>
  (!difficulties || difficulties.length === kinds.length) &&
  kinds.length === game.players.length && game.turn < kinds.length &&
  game.turnOrder.length === kinds.length && new Set(game.turnOrder).size === kinds.length &&
  game.turnOrder.every(seat => seat < kinds.length) && game.players.every((player, index) => player.id === String(index)));

export const parseMatch = (value: unknown) => matchSchema.parse(value);
export type HexislandMatch = z.infer<typeof matchSchema>;
export type GameState = z.infer<typeof stateSchema>;
export type PlayerState = z.infer<typeof playerSchema>;
