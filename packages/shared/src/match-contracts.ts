import { z } from "zod";
import { gameIdSchema, gameOptionsSchema, gameActionSchema, gameViewSchema, gameEventActionSchema, gameDefinitions, getGameDefinition, legacyGameIdentity } from "./game-registry.js";

import { codenamesGuessSecondsSchema, codenamesMasterSlotsSchema, codenamesTeamSchema } from "./codenames.js";

const integer = z.number().int().safe();
const seat = integer.min(0).max(11);
// Development retains the legacy engine-test settings. Casual rosters are edited after creation.
export const createMatchSchema = z.object({ requestId: z.uuid(), game: gameIdSchema, capacity: integer.min(2).max(12), options: gameOptionsSchema, entryAmount: integer.min(0).default(0), development:z.boolean().default(false), casual:z.literal(true).optional(), bots:integer.min(0).max(12).default(0), onlyBots:z.boolean().default(false) }).strict().superRefine((input,ctx)=>{
  const definition=gameDefinitions[input.game];
  const options=definition.options.safeParse(input.options);
  if(!options.success){ctx.addIssue({code:"custom",path:["options"],message:"Configuração inválida para este jogo."});return;}
  if ("teamChoices" in input.options || "masterChoices" in input.options || "masterSlots" in input.options)
    ctx.addIssue({code:"custom",path:["options"],message:"Configure as equipes e os mestres-espiões dentro da sala."});
  if(input.capacity<definition.minPlayers || input.capacity>definition.maxPlayers(options.data))ctx.addIssue({code:"custom",path:["capacity"],message:"Quantidade inválida para este modo."});
  if("bots" in definition && definition.bots === false && (input.bots || input.onlyBots))ctx.addIssue({code:"custom",path:["bots"],message:"Este jogo exige pessoas reais."});
  if(input.onlyBots && input.bots<definition.minPlayers)ctx.addIssue({code:"custom",path:["bots"],message:"Número de bots insuficiente para este jogo."});
});
export const proposeRematchSchema = z.object({ requestId: z.uuid() }).strict();
export function rematchCapacity(game: z.infer<typeof gameIdSchema>, options: unknown, capacity: number, playerCount: number, played: boolean) {
  if (played) return capacity;
  if (playerCount >= gameDefinitions[game].maxPlayers(options)) return null;
  return Math.max(capacity, playerCount + 1);
}
export const lobbyCommandSchema = z.object({ commandId: z.uuid() }).strict();
export const updateLobbySchema = z.object({ commandId: z.uuid(), expectedVersion: integer.positive(), capacity: integer.min(2).max(12), options: gameOptionsSchema, entryAmount: integer.min(0).default(0) }).strict();
export type UpdateLobby = z.infer<typeof updateLobbySchema>;
export const confirmEntrySchema = z.object({ commandId: z.uuid(), expectedVersion: integer.positive(), entryAmount: integer.positive() }).strict();
export type ConfirmEntry = z.infer<typeof confirmEntrySchema>;
export const matchPayoutSchema = z.object({ seat, amount: integer.min(0), house: z.boolean() }).strict();
export const matchEconomyFields = { entryAmount: integer.min(0).default(0), potTotal: integer.min(0).default(0), payouts: z.array(matchPayoutSchema).max(12).default([]), settlement: z.enum(["pending", "paid", "refunded"]).nullable().default(null) };
export const kickMatchSchema = z.object({ commandId: z.uuid(), expectedVersion: integer.positive(), targetUserId: z.uuid() }).strict();
export type KickMatch = z.infer<typeof kickMatchSchema>;
export const matchAbandonSchema = z.object({ commandId: z.uuid(), expectedVersion: integer.positive() }).strict();
export const matchCodeSchema = z.string().regex(/^[A-F0-9]{12}$/);
export const botDifficultySchema = z.enum(["easy", "medium", "hard"]);
export type BotDifficulty = z.infer<typeof botDifficultySchema>;
export const botDifficultyLabels: Record<BotDifficulty, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };
const casualSeatSettings = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("guest"), name: z.string().trim().min(1).max(40) }),
  z.strictObject({ kind: z.literal("bot"), name: z.string().trim().min(1).max(40), difficulty: botDifficultySchema.optional() }),
]);
export const casualSeatCommandSchema = matchAbandonSchema.extend({
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("add"), settings: casualSeatSettings }),
    z.strictObject({ type: z.literal("edit"), participantId: z.uuid(), settings: casualSeatSettings }),
    z.strictObject({ type: z.literal("remove"), participantId: z.uuid() }),
  ]),
});
export type CasualSeatCommand = z.infer<typeof casualSeatCommandSchema>;
export const matchParticipantSchema = z.object({ localControllerId: z.uuid().optional(), bot: z.literal(true).optional(), difficulty: botDifficultySchema.optional(), userId: z.uuid(), username: z.string(), displayName: z.string(), avatarUrl: z.string().nullable(), equippedHatUrl: z.string().optional(), seat: integer.min(0) }).strict();
const fixedMatchParticipantSchema = matchParticipantSchema.extend({ seat });
export const cancellationDurationSeconds = 60;
export const cancellationProposalSchema=z.object({id:z.uuid(),proposedBy:z.uuid(),eligibleUserIds:z.array(z.uuid()).min(1).max(12),acceptedUserIds:z.array(z.uuid()).min(1).max(12),createdAt:z.iso.datetime()}).strict();
export const cancellationVoteSchema=matchAbandonSchema.extend({proposalId:z.uuid(),accept:z.boolean()}).strict();
export const matchRoomFields = { cancellation:cancellationProposalSchema.nullable().optional(), development:z.boolean().default(false), casual:z.literal(true).optional(), bots:integer.min(0).max(12).default(0), onlyBots:z.boolean().default(false), beta:z.boolean().optional(), ...matchEconomyFields, id: z.uuid(), code: matchCodeSchema, game: gameIdSchema, rulesVersion: integer.positive(), version: integer.positive(), capacity: integer.min(2).max(12), options: gameOptionsSchema, hostId: z.uuid(), participants: z.array(fixedMatchParticipantSchema).max(12) };
export const lobbySchema = z.object({ ...matchRoomFields, status: z.literal("lobby"), state: z.null(), lobbyExpiresAt:z.iso.datetime().nullable().optional(), pendingInvitations: z.array(z.object({userId:z.uuid(),username:z.string(),displayName:z.string().optional(),avatarUrl:z.string().nullable(),equippedHatUrl:z.string().optional()}).strict()).default([]), onlineUserIds:z.array(z.uuid()).default([]), confirmedUserIds:z.array(z.uuid()).default([]) }).strict();
export type LobbyList = z.infer<typeof lobbyListSchema>;
export const gameMatchSchema=z.object({...matchRoomFields,status:z.enum(["playing","finished","abandoned"]),participants:z.array(matchParticipantSchema),state:gameViewSchema,controlledSeats: z.array(seat).max(12).optional(), activeDurationSeconds: z.number().int().min(0).nullable().default(null), durationSeconds:integer.min(0).nullable().default(null)}).strict().superRefine((room,ctx)=>{
  const definition=getGameDefinition(room.game)!;
  if (!definition.continuous && (room.participants.length > 12 || room.participants.some(person => person.seat > 11)))
    ctx.addIssue({code:"custom",path:["participants"],message:"Vagas inválidas para este jogo."});
  if(!definition.options.safeParse(room.options).success)ctx.addIssue({code:"custom",path:["options"],message:"Configuração inválida para este jogo."});
  if(!definition.view.safeParse(room.state).success)ctx.addIssue({code:"custom",path:["state"],message:"Estado inválido para este jogo."});
});
export const matchSummarySchema = z.object({ ...matchRoomFields, status: z.literal("playing"), round: integer.positive(), controllerIds: z.array(z.uuid()).max(12) }).strict();
export const continuousRoomListItemSchema = z.object({
  room: lobbySchema, boardStatus: z.enum(["playing", "finished", "abandoned"]).nullable(),
}).strict();
export const continuousTeamSchema = lobbyCommandSchema.extend({ team: codenamesTeamSchema.nullable() });
export const continuousMasterSchema = lobbyCommandSchema.extend({ claim: z.boolean() });
export const continuousMasterSlotsSchema = matchAbandonSchema.extend({ masterSlots: codenamesMasterSlotsSchema });
export const continuousStartSchema = matchAbandonSchema.extend({
  masterSlots: codenamesMasterSlotsSchema,
  guessSeconds: codenamesGuessSecondsSchema.optional(),
});
export const lobbyListSchema = z.object({ continuousRooms:z.array(continuousRoomListItemSchema).optional(), dixitPlayerLimit:z.number().int().nonnegative().optional(), ownedLobbies:z.array(lobbySchema).optional(), testMatches:z.array(matchSummarySchema).optional(), testLobbies:z.array(lobbySchema).optional(), tests:z.array(z.object({hostId:z.uuid().optional(),code:matchCodeSchema,game:gameIdSchema,status:z.enum(["lobby","playing"])})).optional(), items: z.array(lobbySchema).max(100), joined: z.array(lobbySchema), owned: lobbySchema.nullable(), active: gameMatchSchema.nullable() }).strict();
export type MatchSummary = z.infer<typeof matchSummarySchema>;
export const matchListSchema = z.object({ items: z.array(matchSummarySchema).max(100) }).strict();
export type CreateMatch = z.infer<typeof createMatchSchema>;


export type Lobby = z.infer<typeof lobbySchema>;
export type MatchParticipant = z.infer<typeof matchParticipantSchema>;

// Lobby invitations expose only public account data and a short presence lease.
export const invitePlayerSchema = z.object({ targetUserId: z.uuid() }).strict();
export const lobbyPlayersQuerySchema = z.object({ q: z.string().trim().max(80).default("") }).strict();
export const lobbyPlayersSchema = z.object({ items: z.array(z.object({
  userId: z.uuid(), username: z.string(), displayName: z.string(), avatarUrl: z.string().nullable(), equippedHatUrl: z.string().optional(), online: z.boolean(), invited: z.boolean(),
}).strict()), hasMore: z.boolean() }).strict();
export const lobbyInvitationDurationMs = 24 * 60 * 60 * 1000;
export const lobbyInvitationsSchema = z.object({ items: z.array(z.object({
  code: matchCodeSchema, username: z.string(), displayName: z.string().optional(), avatarUrl: z.string().nullable(), equippedHatUrl: z.string().optional(), game:gameIdSchema.default(legacyGameIdentity.id), gameName:z.string().default(legacyGameIdentity.name), development:z.boolean().default(false),
  expiresAt: z.iso.datetime().optional(),
}).strict()) }).strict();
export type LobbyPlayers = z.infer<typeof lobbyPlayersSchema>;
export type LobbyInvitations = z.infer<typeof lobbyInvitationsSchema>;

export const gameRoomSchema=z.union([lobbySchema,gameMatchSchema]);
export const gameFrameSchema=z.object({version:integer.positive(),action:gameEventActionSchema,state:gameViewSchema}).strict();
export const gameRoomSyncSchema=z.object({room:gameRoomSchema,board:gameMatchSchema.nullable().optional(),frames:z.array(gameFrameSchema),reset:z.boolean()});
export const gameCommandSchema=z.object({commandId:z.uuid(),expectedVersion:integer.positive(),seat:seat.optional(),action:gameActionSchema}).strict();

// Private to the authenticated account; contains navigation data only.
export const personalMatchesSchema = z.object({ items: z.array(z.object({
  code: matchCodeSchema, game: gameIdSchema, gameName: z.string(),
  status: z.enum(["lobby", "playing"]), development: z.boolean(),
  lobbyExpiresAt:z.iso.datetime().nullable().optional(),
  yourTurn: z.boolean(), turnKey: z.string().nullable(),
  participants: z.array(fixedMatchParticipantSchema.extend({ userId:z.uuid().nullable(), bot:z.boolean().optional() })).max(12).default([]),
}).strict()) }).strict();
export type PersonalMatches = z.infer<typeof personalMatchesSchema>;

export const gameExecutionResultSchema=z.object({match:gameMatchSchema,before:gameViewSchema,frames:z.array(gameFrameSchema)}).strict();
export const gameMatchResultSchema=z.union([gameExecutionResultSchema,z.object({ok:z.literal(true)}).strict()]);
export type GameRoom=z.infer<typeof gameRoomSchema>;
export type GameRoomSync=z.infer<typeof gameRoomSyncSchema>;
export type GameCommand=z.infer<typeof gameCommandSchema>;

export const lobbyActionResultSchema = z.union([gameRoomSchema,z.object({code:matchCodeSchema,status:z.literal("started")}).strict(), z.object({code:matchCodeSchema,status:z.literal("closed")}).strict()]);
