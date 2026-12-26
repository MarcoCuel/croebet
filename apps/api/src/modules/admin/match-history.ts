import { equippedHat, equippedHatImage } from "../shop/equipped-hat.ts";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { matchHistoryItemSchema, matchHistoryListSchema, gameReplaySchema, gameDefinitions, gameTestRoles, legacyGameIdentity, spyfallTableRulesVersion, type matchHistoryQuerySchema } from "@croebet/shared";
import {gameDriver,gameDriverForVersion,archivedGame} from "../games/registry.ts";
import { avatarUrl } from "../avatars/storage.ts";
import { MatchEconomyError, refundCancelledMatch } from "../matches/economy.ts";
import { adminTransaction, audit, ManagementError } from "./service.ts";
const identities = z.array(z.object({ seat: z.number().int(), userId: z.uuid().nullable(), name: z.string() }));
type ArchiveRow = { beta?:boolean; casual?:boolean; development?:boolean; valid_for_stats?:boolean; duration_seconds?:number|null; active_seconds?:number|null; entry_amount?:string; pot_total?:string; payouts?:unknown; settlement?:string; id: string; game_id: string; code: string; rules_version: number; status: string; options: unknown; participants: unknown; state: unknown; started_at: Date; ended_at: Date | null; frame_count: number };
type Profiles = ReadonlyMap<string, { avatarUrl: string | null; equippedHatUrl?: string; name: string; username?: string }>;
export function historyItem(row: ArchiveRow, profiles?: Profiles) {
  const game=archivedGame(row.state);
  const driver = gameDriverForVersion(game, row.rules_version) ?? gameDriver(game);
  const players=driver.summarize(row.state);
  const people = identities.parse(row.participants);
  return matchHistoryItemSchema.parse({
    entryAmount:Number(row.entry_amount ?? 0),potTotal:Number(row.pot_total ?? 0),payouts:row.payouts ?? [],settlement:row.settlement ?? null,
    development:row.development ?? false, beta:row.beta ?? false, ...(row.casual ? { casual: true } : {}), durationSeconds:row.development ? row.duration_seconds ?? null : (row.ended_at ? Math.max(0,Math.floor((row.ended_at.getTime()-row.started_at.getTime())/1000)) : null), activeDurationSeconds:row.active_seconds ?? null,
    validForStats: !row.development && !row.beta && !row.casual && row.status === "finished" && row.ended_at && (row.state as { phase: string }).phase === "over" ? row.valid_for_stats ?? true : null,
    game,id: row.id, gameId: row.game_id, code: row.code, rulesVersion: row.rules_version, status: row.status, options: row.options,
    startedAt: row.started_at.toISOString(), endedAt: row.ended_at?.toISOString() ?? null, frameCount: row.frame_count,
    players: players.map((player, seat) => {
      const person = people.find(participant => participant.seat === seat);
      const profile = person?.userId ? profiles?.get(person.userId) : undefined;
      return { seat, userId: person?.userId ?? null, ...(profile?.username && { username: profile.username }), name: profile?.name || person?.name || player.name,
        avatarUrl: profile?.avatarUrl ?? null, ...(profile?.equippedHatUrl ? { equippedHatUrl: profile.equippedHatUrl } : {}), score: player.score,
        ...(player.placement !== undefined && { placement: player.placement }),
        winner: row.status === "finished" && player.winner, bot: player.bot };
    }),
  });
}
async function readParticipantProfiles(client: Pool | PoolClient, rows: ArchiveRow[]): Promise<Profiles> {
  const ids = [...new Set(rows.flatMap(row => identities.parse(row.participants).flatMap(person => person.userId ? [person.userId] : [])))];
  const users = ids.length ? (await client.query<{ id: string; avatar_key: string | null; hat_image_id?: string | null; display_name: string; username: string; status: string }>(
    `select u.id,u.avatar_key,u.display_name,u.username,u.status,${equippedHatImage} as hat_image_id from users u where u.id=any($1::uuid[])`, [ids],
  )).rows : [];
  return new Map(users.map(user => [user.id, {
    avatarUrl: avatarUrl(user.avatar_key), ...equippedHat(user.hat_image_id), name: user.display_name?.trim() || user.username,
    username: user.status === "active" ? user.username : undefined,
  }]));
}
const selection = "select a.*,s.entry_amount,s.pot_total,s.payouts,s.status as settlement, (select count(*)::int from game_match_archive_frames f where f.match_id=a.id) frame_count from game_match_archives a left join game_match_stakes s on s.match_id=a.id";
// Development reads only the persisted spectator projection, never the private snapshot.
const testSelection = `select m.id,m.game_id,m.code,m.owner_id,m.rules_version,m.status,m.options,m.participants,m.state,m.ended_at,true as development,
  coalesce(m.started_at,m.recorded_at) as started_at,
  case when m.started_at is not null and m.ended_at is not null then floor(extract(epoch from (m.ended_at-m.started_at)))::int end as duration_seconds,
  case when m.started_at is not null and m.only_bots then floor(m.playback_milliseconds/1000.0)::int end as active_seconds,
  (select count(*)::int from game_test_archive_frames f where f.match_id=m.id) as frame_count
  from game_test_archives m where (m.rules_version>=${spyfallTableRulesVersion} or not exists (select 1 from games g where g.id=m.game_id and g.module_id='spyfall'))`;
export async function readGameHistory(pool: Pool, gameId: string, query: z.infer<typeof matchHistoryQuerySchema>) {
  const development=query.source==="development";
  const source=development?`select * from (${testSelection}) a`:selection;
  const rows = await pool.query<ArchiveRow>(`${source} where a.game_id=$1 ${development ? "" : query.source === "beta" ? "and a.beta" : query.source === "casual" ? "and a.casual" : "and not a.beta and not a.casual"}
    and ($2='all' or a.status=$2) and ($3='' or strpos(lower(a.code),lower($3))>0
      or exists(select 1 from jsonb_array_elements(a.participants) p where strpos(lower(p->>'name'),lower($3))>0))
    order by a.started_at desc,a.id desc limit $4 offset $5`, [gameId, query.status, query.q, query.limit + 1, query.offset]);
  const visible = rows.rows.slice(0,query.limit);
  const profiles = await readParticipantProfiles(pool, visible);
  const averages=development?(await pool.query(`select g.module_id as game, a.options,
    jsonb_array_length(a.state->'players') as players,only_bots as "onlyBots",count(*)::int as count,
    avg(extract(epoch from (ended_at-started_at)))::float8 as "durationSeconds",
    case when only_bots then avg(playback_milliseconds/1000.0)::float8 end as "activeDurationSeconds"
    from game_test_archives a join games g on g.id=a.game_id where a.game_id=$1 and a.status='finished' and started_at is not null and ended_at is not null
      and (g.module_id<>'spyfall' or (a.rules_version>=${spyfallTableRulesVersion} and a.state->'reveal'->>'winner' is not null))
    group by g.module_id,a.options,jsonb_array_length(state->'players'),only_bots order by a.options::text,players,only_bots`,[gameId])).rows:[];
  return matchHistoryListSchema.parse({ items: visible.map(row => historyItem(row, profiles)), hasMore: rows.rows.length>query.limit, averages });
}
export function readMatchReplay(pool: Pool, gameId: string, matchId: string, offset: number, limit: number) {
  return readReplay(pool, matchId, offset, limit, { gameId });
}
export function setMatchValidity(pool: Pool, actorId: string, hash: string, gameId: string, matchId: string, validForStats: boolean) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    const result = await client.query<{ valid_for_stats: boolean }>(`select valid_for_stats from game_match_archives
      where id=$1 and game_id=$2 and not beta and not casual and status='finished' and ended_at is not null and state->>'phase'='over' for update`, [matchId, gameId]);
    const match = result.rows[0];
    if (!match) throw new ManagementError(404, "NOT_FOUND", "Partida oficial finalizada não encontrada.");
    if (match.valid_for_stats !== validForStats) {
      await client.query("update game_match_archives set valid_for_stats=$2 where id=$1", [matchId, validForStats]);
      await audit(client, actorId, matchId, "match.validity", "Validade para estatísticas", { gameId, before: match.valid_for_stats, after: validForStats });
    }
    return { validForStats };
  });
}
export function readOwnMatchReplay(pool: Pool, participantId: string, code: string, offset: number, limit: number) {
  return readReplay(pool, code, offset, limit, { participantId });
}

export function cancelAdminMatch(pool: Pool, actorId: string, hash: string, gameId: string, matchId: string) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    // Codenames locks the room before its board and keeps the room open after cancellation.
    const { rows: [room] } = await client.query<{ id: string }>(`select room.id from game_matches room
      join game_matches board on board.continuous_room_id=room.id
      where board.id=$1 and board.game_id=$2 and board.game_slug='codenames' for update of room`, [matchId, gameId]);
    const { rows: [match] } = await client.query<{ code: string; status: string; development: boolean }>(`
      select code,status,development from game_matches where id=$1 and game_id=$2 and state is not null for update`, [matchId, gameId]);
    if (!match) throw new ManagementError(404, "NOT_FOUND", "Partida não encontrada.");
    if (match.status === "abandoned" && (await client.query(
      "select 1 from admin_audit where target_id=$1 and action='match.cancel' limit 1", [matchId],
    )).rows.length) return { ok: true as const };
    if (match.status !== "playing") throw new ManagementError(409, "MATCH_NOT_PLAYING", "A partida já saiu de andamento.");
    if (!match.development) {
      try {
        await refundCancelledMatch(client, matchId, match.code, "Devolução por cancelamento administrativo");
      } catch (error) {
        if (error instanceof MatchEconomyError) throw new ManagementError(409, error.code, error.message);
        throw error;
      }
    }
    await client.query("update game_matches set status='abandoned',version=version+1,updated_at=clock_timestamp() where id=$1", [matchId]);
    if (room) await client.query("update game_matches set version=version+1,updated_at=clock_timestamp() where id=$1", [room.id]);
    await audit(client, actorId, matchId, "match.cancel", "Cancelamento administrativo", { gameId, code: match.code, development: match.development });
    return { ok: true as const };
  });
}

async function readReplay(pool: Pool, matchId: string, offset: number, limit: number, scope: { gameId: string } | { participantId: string }) {
  const client = await pool.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const condition = "gameId" in scope ? "a.game_id=$1" : "a.status in ('finished','abandoned') and exists (select 1 from jsonb_array_elements(a.participants) p where p->>'userId'=$1::text)";
    const scopeId = "gameId" in scope ? scope.gameId : scope.participantId;
    let rows = await client.query<ArchiveRow>(`${selection} where ${condition} and ${"gameId" in scope ? "a.id" : "a.code"}=$2`, [scopeId, matchId]);
    let development=false;
    if(!rows.rows[0]) {
      // Admin history is already permission-checked by its route. Personal replay
      // requires participation or the tester who owns the bot-only test.
      const allowed="gameId" in scope?"m.game_id=$1":`m.status in ('finished','abandoned')
        and (not exists(select 1 from games g where g.id=m.game_id and g.module_id='hexisland') or exists(select 1 from users u where u.id=$1::uuid and u.role=any($3::text[]) and u.status='active'))
        and (
        exists(select 1 from jsonb_array_elements(m.participants) p where p->>'userId'=$1::text) or
        (m.owner_id=$1::uuid and exists(select 1 from users u where u.id=$1::uuid and u.role=any($3::text[]) and u.status='active')))`;
      rows=await client.query<ArchiveRow>(`select * from (${testSelection} and ${allowed} and m.${"gameId" in scope?"id":"code"}=$2) a`,[scopeId, matchId, ...("gameId" in scope ? [] : [gameTestRoles])]);
      development=true;
    }
    if (!rows.rows[0]) throw new ManagementError(404,"NOT_FOUND","Partida não encontrada.");
    const frames = await client.query<{event: unknown}>(`select event from ${development?"game_test_archive_frames":"game_match_archive_frames"} where match_id=$1 order by version limit $2 offset $3`, [rows.rows[0].id,limit+1,offset]);
    const profiles = await readParticipantProfiles(client, rows.rows);
    const match = historyItem(rows.rows[0], profiles);
    const definition = gameDefinitions[match.game ?? legacyGameIdentity.id];
    const result = gameReplaySchema.parse({ match, finalState: definition.view.parse(rows.rows[0].state), frames: frames.rows.slice(0,limit).map(f=>f.event), offset, hasMore: frames.rows.length>limit });
    await client.query("commit");
    return result;
  } catch (error) { await client.query("rollback"); throw error; } finally { client.release(); }
}
