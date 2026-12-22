import { z } from "zod";
import { lobbyClosedNoticeSchema } from "@croebet/shared";

// Internal wake-up signals carry identifiers only; persisted state authorizes emission.
export const matchNotificationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("room"), code: z.string(), directory: z.boolean(), matches: z.boolean() }).strict(),
  lobbyClosedNoticeSchema.extend({ kind: z.literal("lobby-closed"), userId: z.uuid() }),
  z.object({ kind: z.literal("account"), userId: z.string() }).strict(),
  z.object({ kind: z.literal("invitation"), userId: z.string(), code: z.string() }).strict(),
  z.object({ kind: z.literal("presence"), code: z.string() }).strict(),
  z.object({ kind: z.literal("auth"), userId: z.string() }).strict(),
  z.object({ kind: z.literal("catalog") }).strict(),
  z.object({ kind: z.literal("equipped-hat") }).strict(),
]);
export type Refresh = { room?: boolean; directory?: boolean; matches?: boolean; invitations?: boolean; presence?: boolean; auth?: boolean; personal?: boolean };
export function notificationRefresh(event: z.infer<typeof matchNotificationSchema>, connection: { actor: string | null; code?: string; watching: boolean; directoryWatching: boolean; personalCodes?: ReadonlySet<string> }): Refresh {
  const directory = connection.directoryWatching;
  switch (event.kind) {
    case "room": return { room: connection.watching && connection.code === event.code, directory: directory && event.directory, matches: directory && event.matches, personal: !!connection.actor && !!connection.personalCodes?.has(event.code) };
    case "lobby-closed": return connection.actor === event.userId ? { presence: true, personal: true } : {};
    case "presence": return { room: connection.watching && connection.code === event.code, directory };
    case "account": return connection.actor === event.userId ? { directory, presence: true, personal: true } : {};
    case "invitation": return { room: connection.watching && connection.code === event.code, directory, invitations: connection.actor === event.userId };
    case "auth": return connection.actor === event.userId ? { auth: true } : {};
    case "equipped-hat": return { room: connection.watching && !!connection.code, directory, matches: directory, invitations: !!connection.actor, personal: !!connection.actor };
    case "catalog": return { directory, matches: directory, invitations: !!connection.actor, personal: !!connection.actor };
  }
}
