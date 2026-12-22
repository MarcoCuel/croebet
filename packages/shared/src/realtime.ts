import { z } from "zod";
import { confirmEntrySchema, createMatchSchema, proposeRematchSchema, invitePlayerSchema, kickMatchSchema, lobbyCommandSchema, lobbyInvitationsSchema, matchAbandonSchema, matchCodeSchema, gameCommandSchema, updateLobbySchema } from "./matches.js";

const code = { code: matchCodeSchema };
export const matchSpectatorsSchema = z.object({ ...code, names: z.array(z.string()) }).strict();
export const matchWatchSchema = z.object({ code: matchCodeSchema.optional(), active: z.boolean().default(true), directory: z.boolean().default(true), afterVersion: z.number().int().nonnegative().default(0) }).strict();
export const realtimeRequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), input: createMatchSchema }).strict(),
  z.object({ type: z.literal("rematch"), ...code, input: proposeRematchSchema }).strict(),
  ...(["join", "leave", "keep-open"] as const).map(type => z.object({ type: z.literal(type), ...code, input: lobbyCommandSchema }).strict()),
  z.object({ type: z.literal("confirm-entry"), ...code, input: confirmEntrySchema }).strict(),
  ...(["start", "close"] as const).map(type => z.object({ type: z.literal(type), ...code, input: matchAbandonSchema }).strict()),
  z.object({ type: z.literal("update"), ...code, input: updateLobbySchema }).strict(),
  z.object({ type: z.literal("kick"), ...code, input: kickMatchSchema }).strict(),
  z.object({ type: z.literal("command"), ...code, input: gameCommandSchema }).strict(),
  z.object({ type: z.literal("abandon"), ...code, input: matchAbandonSchema }).strict(),
  z.object({ type: z.literal("invite"), ...code, input: invitePlayerSchema }).strict(),
  z.object({ type: z.literal("decline"), ...code }).strict(),
  z.object({ type: z.literal("presence") }).strict(),
]);
export const realtimeReplySchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: z.unknown() }).strict(),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }).strict() }).strict(),
]);
export type RealtimeRequest = z.infer<typeof realtimeRequestSchema>;
export type RealtimeReply = z.infer<typeof realtimeReplySchema>;
export const lobbyClosedNoticeSchema = z.object({ ...code, reason: z.enum(["host-closed", "no-eligible-host", "duplicate-owner"]) }).strict();
export const onlineCountSchema = z.number().int().nonnegative();
export const onlineUsersSchema = z.array(z.object({
  username: z.string(), displayName: z.string(), avatarUrl: z.string().nullable(), equippedHatUrl: z.string().optional(),
}).strict());
export type OnlineUsers = z.infer<typeof onlineUsersSchema>;
export const presenceSnapshotSchema = lobbyInvitationsSchema.extend({ onlineCount: onlineCountSchema, emblems: z.array(z.object({ id: z.uuid(), name: z.string() })).optional() }).strict();
export type PresenceSnapshot = z.infer<typeof presenceSnapshotSchema>;
