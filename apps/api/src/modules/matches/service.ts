import { equippedHat, equippedHatImage, readEquippedHat } from "../shop/equipped-hat.ts";
import { recordEmblemPresence } from "../achievements/emblems.ts";
import { reconcileOnlineAchievements } from "../achievements/service.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { codenamesOptionsSchema, codenamesTeamSchema, type CodenamesTeam, lobbyPlayersSchema, lobbyInvitationDurationMs, lobbyInvitationsSchema, rematchCapacity, lobbySchema, lobbyListSchema, lobbyActionResultSchema, updateLobbySchema, gameExecutionResultSchema, matchListSchema,  type BotDifficulty, type CasualSeatCommand, type CreateMatch, type GameCommand, type GameView, type GameEngineAction, type GameId, type GameRoom, type MatchParticipant, type Room, type UpdateLobby, type KickMatch } from "@croebet/shared";
import { gameDriver, gameDriverForVersion, gameDriverVersions } from "../games/registry.ts";
import { publishedDixitPlayerLimit } from "../games/dixit-deck.ts";
import { isSpyfallGuessing } from "../games/spyfall/table.ts";
import { cancellationProposalSchema, createMatchSchema, dixitMinimumCards, gameRoomSchema, gameRoomSyncSchema, gameMatchResultSchema, onlineUsersSchema, personalMatchesSchema, presenceSnapshotSchema, gameDefinitions, gameTestRoles, getGameDefinition, spyfallLocalCardSchema, spyfallTableRulesVersion } from "@croebet/shared";

import { avatarUrl } from "../avatars/storage.ts";
import { cancellationApproved, hasExpiredCancellation, resolveCancellation } from "./cancellation.ts";
import { fundMatch, settleMatch, readMatchEconomy, readMatchEconomies, MatchEconomyError } from "./economy.ts";
import { WalletError } from "../wallet/service.ts";
import { SetupUnavailable, type GameSetup, type MatchDriver } from "./driver.ts";
import { execute } from "./execution.ts";
import { readMatchReplay } from "../admin/match-history.ts";

export class MatchError extends Error {
  code: string; status: number;
  constructor(code: string, status: number, message: string) { super(message); this.code=code; this.status=status; }
}
export const matchLifecycleLock = "select pg_advisory_xact_lock(47851234)";

async function checkLobbyCapacity(client: PoolClient, game: GameId, capacity: number) {
  if (game !== "dixit") return;
  const limit = await publishedDixitPlayerLimit(client);
  if (capacity > limit) throw new MatchError("DIXIT_DECK_TOO_SMALL", 409, limit
    ? `O baralho publicado do Dixit permite até ${limit} jogadores.`
    : `O Dixit precisa de um baralho publicado com pelo menos ${dixitMinimumCards(3)} cartas para abrir uma sala.`);
}

type Row = { continuous_room_id?: string | null; lobby_expires_at: Date; development:boolean; beta:boolean; casual:boolean; bots:number; only_bots:boolean; entry_amount: string; created_by: string; id: string; code: string; game_id: string; game_slug: GameId; owner_id: string; capacity: number; options: unknown; rules_version: number; version: number; status: Room["status"]; state: unknown };
type RoomAccess = Pick<Row, "id" | "game_slug" | "owner_id" | "status" | "development" | "beta" | "continuous_room_id">;
type ParticipantRow = { bot: boolean; bot_difficulty: BotDifficulty | null; local_controller_id?: string; match_id: string; user_id: string; username: string; display_name: string; avatar_key: string | null; hat_image_id?: string | null; seat: number };
type Client = Pool | PoolClient;
type Frame = {version:number;state:GameView;action:GameEngineAction|{type:"start"}|{type:"replace";seat:number}};
function isSpyfallTable(row: Row) {
  return row.game_slug === "spyfall" && row.rules_version === spyfallTableRulesVersion;
}

function requireNoSpyfallGuess(row: Row) {
  if (row.status === "playing" && isSpyfallTable(row) && isSpyfallGuessing(row.state))
    throw new MatchError("ACTION_UNAVAILABLE", 409, "Aguarde o espião confirmar o palpite.");
}

function resolveDriver(row:Row) {
  const driver=gameDriverForVersion(row.game_slug,row.rules_version);
  if(!driver)throw new MatchError("RULES_VERSION",409,"Versão de regras indisponível.");
  return driver;
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const continuousMatchGames = (Object.keys(gameDefinitions) as GameId[]).filter(game =>
  getGameDefinition(game)?.continuous);

function readLobbyReceipt(response: Record<string, unknown>) {
  // Idempotent requests can still replay a receipt from before hats belonged to players.
  const receipt = { ...response };
  delete receipt.hostHatUrl;
  return receipt;
}

async function participants(client: Client, ids: string[]) {
  const result = new Map<string,MatchParticipant[]>();
  if (!ids.length) return result;
  const rows = await client.query<ParticipantRow>(`select p.match_id,coalesce(p.user_id,p.id) as user_id,p.seat,(p.kind='bot' and p.user_id is null) as bot,p.bot_difficulty,coalesce(u.username,'') as username,coalesce(u.display_name,p.name) as display_name,u.avatar_key,${equippedHatImage} as hat_image_id,case when p.kind='guest' then p.controller_id end as local_controller_id from game_match_players p left join users u on u.id=p.user_id where p.match_id=any($1::uuid[]) order by p.match_id,p.joined_at,p.seat`,[ids]);
  for (const row of rows.rows) {
    const list=result.get(row.match_id) ?? [];
    list.push({ ...(row.bot ? { bot: true } : {}), ...(row.bot_difficulty ? { difficulty: row.bot_difficulty } : {}), ...(row.local_controller_id ? { localControllerId: row.local_controller_id } : {}), userId:row.user_id,username:row.username,displayName:row.display_name,avatarUrl:avatarUrl(row.avatar_key), ...equippedHat(row.hat_image_id),seat:row.seat });
    result.set(row.match_id,list);
  }
  return result;
}
function view(row: Row, members: MatchParticipant[], seat:number|null=null): GameRoom {
  const driver=resolveDriver(row);
  const common={ development:row.development,...(row.beta ? { beta: true } : {}),...(row.casual ? { casual: true } : {}),bots:row.bots,onlyBots:row.only_bots, entryAmount:Number(row.entry_amount ?? 0), id:row.id,code:row.code,game:row.game_slug,rulesVersion:row.rules_version,version:row.version,hostId:row.owner_id,capacity:row.capacity,options:gameDefinitions[row.game_slug].options.parse(row.options),participants:members };
  return row.status==="lobby" ? lobbySchema.parse({ ...common,status:"lobby",state:null,lobbyExpiresAt:row.development || getGameDefinition(row.game_slug)?.continuous ? null :row.lobby_expires_at?.toISOString() }) : gameRoomSchema.parse({ ...common,status:row.status,state:driver.projectFor(driver.parse(row.state),seat) });
}
async function reservations(client: Client, id: string) {
  return (await client.query<{userId:string;username:string;displayName:string;avatarUrl:string|null;hat_image_id?:string|null}>(`select u.id as "userId",u.username,u.display_name as "displayName",u.avatar_key as "avatarUrl",${equippedHatImage} as hat_image_id from game_match_invitations i join users u on u.id=i.recipient_id where i.match_id=$1 and i.expires_at>clock_timestamp() and not exists(select 1 from game_match_players p where p.match_id=i.match_id and p.user_id=i.recipient_id) order by i.expires_at,i.id`,[id])).rows.map(({hat_image_id, ...p})=>({...p,avatarUrl:avatarUrl(p.avatarUrl),...equippedHat(hat_image_id)}));
}
async function roomView(client: Client, row: Row, members: MatchParticipant[], seat:number|null=null): Promise<GameRoom> {
  const room=gameRoomSchema.parse({...view(row,members,seat),...(Number(row.entry_amount)>0?await readMatchEconomy(client,row.id):{})});
  if (room.status === "finished") {
    const timing = await client.query<{ seconds: string | null; active: string | null }>(`select
      floor(greatest(0,extract(epoch from (coalesce(a.ended_at,m.ended_at)-coalesce(a.started_at,m.started_at)))))::text as seconds,
      case when development and only_bots and m.started_at is not null then floor(playback_milliseconds/1000.0)::text end as active
      from game_matches m left join game_match_archives a on a.id=m.id where m.id=$1 and m.ended_at is not null and m.started_at is not null`, [row.id]);
    if ("durationSeconds" in room) {
      room.durationSeconds = timing.rows[0]?.seconds == null ? null : Number(timing.rows[0].seconds);
      room.activeDurationSeconds = timing.rows[0]?.active == null ? null : Number(timing.rows[0].active);
    }
  }
  if(room.status!=="lobby")return {...room,cancellation:row.status==="playing"?await readCancellation(client,row.id):null};
  room.confirmedUserIds=Number(row.entry_amount)>0?(await client.query<{user_id:string}>("select user_id from game_match_players where match_id=$1 and (confirmed_entry_amount=$2 or user_id=$3) order by seat",[row.id,row.entry_amount,row.owner_id])).rows.map(p=>p.user_id):[];
  room.pendingInvitations=await reservations(client,row.id);
  room.onlineUserIds=(await client.query<{user_id:string}>("select distinct user_id from match_presence where match_id=$1 and expires_at>clock_timestamp() order by user_id",[row.id])).rows.map(p=>p.user_id);
  room.onlineUserIds.push(...members.filter(person => person.localControllerId && room.onlineUserIds!.includes(person.localControllerId)).map(person => person.userId));
  return room;
}
type EconomyMap = Awaited<ReturnType<typeof readMatchEconomies>>;
type Reservation = { userId:string; username:string; displayName:string; avatarUrl:string|null; equippedHatUrl?:string };
type ConfirmedPlayer = { user_id:string; confirmed_entry_amount:string|null };
type Cancellation = z.infer<typeof cancellationProposalSchema>;

async function reservationsByMatch(client: Client, ids: string[]) {
  const result = new Map<string, Reservation[]>();
  if (!ids.length) return result;
  const rows = await client.query<{match_id:string;userId:string;username:string;displayName:string;avatarUrl:string|null;hat_image_id?:string|null}>(`
    select i.match_id,u.id as "userId",u.username,u.display_name as "displayName",u.avatar_key as "avatarUrl",${equippedHatImage} as hat_image_id
    from game_match_invitations i join users u on u.id=i.recipient_id
    where i.match_id=any($1::uuid[]) and i.expires_at>clock_timestamp()
      and not exists(select 1 from game_match_players p where p.match_id=i.match_id and p.user_id=i.recipient_id)
    order by i.match_id,i.expires_at,i.id`,[ids]);
  for (const row of rows.rows) {
    const list=result.get(row.match_id) ?? [];
    list.push({ userId:row.userId, username:row.username, displayName:row.displayName, avatarUrl:avatarUrl(row.avatarUrl), ...equippedHat(row.hat_image_id) });
    result.set(row.match_id,list);
  }
  return result;
}

async function onlineUsersByMatch(client: Client, ids: string[]) {
  const result = new Map<string,string[]>();
  if (!ids.length) return result;
  const rows = await client.query<{match_id:string;user_id:string}>(`select distinct match_id,user_id from match_presence
    where match_id=any($1::uuid[]) and expires_at>clock_timestamp() order by match_id,user_id`,[ids]);
  for (const row of rows.rows) {
    const list=result.get(row.match_id) ?? [];
    list.push(row.user_id); result.set(row.match_id,list);
  }
  return result;
}

async function confirmedByMatch(client: Client, ids: string[]) {
  const result = new Map<string,ConfirmedPlayer[]>();
  if (!ids.length) return result;
  const rows = await client.query<{match_id:string;user_id:string;confirmed_entry_amount:string|null}>(`select match_id,user_id,confirmed_entry_amount
    from game_match_players where match_id=any($1::uuid[]) and user_id is not null order by match_id,seat`,[ids]);
  for (const row of rows.rows) {
    const list=result.get(row.match_id) ?? [];
    list.push({ user_id:row.user_id, confirmed_entry_amount:row.confirmed_entry_amount }); result.set(row.match_id,list);
  }
  return result;
}

async function cancellationsByMatch(client: Client, ids: string[]) {
  const result = new Map<string,Cancellation>();
  if (!ids.length) return result;
  const rows = await client.query<{match_id:string;id:string;proposed_by:string;eligible_user_ids:string[];accepted_user_ids:string[];created_at:Date}>(`
    select match_id,id,proposed_by,eligible_user_ids,accepted_user_ids,created_at from game_match_cancellations
    where match_id=any($1::uuid[]) and status='pending'`,[ids]);
  for (const row of rows.rows) result.set(row.match_id,cancellationProposalSchema.parse({
    id:row.id, proposedBy:row.proposed_by, eligibleUserIds:row.eligible_user_ids,
    acceptedUserIds:row.accepted_user_ids, createdAt:row.created_at.toISOString(),
  }));
  return result;
}

/** Directory projection: load every per-room relation in one query per relation. */
async function listRoomViews(client: Client, rows: Row[], people: Map<string,MatchParticipant[]>) {
  const ids=rows.map(row=>row.id);
  const paid=rows.filter(row=>Number(row.entry_amount)>0).map(row=>row.id);
  const playing=rows.filter(row=>row.status==="playing").map(row=>row.id);
  // A PoolClient executes one statement at a time; keep the batched reads
  // sequential instead of issuing concurrent Promise.all queries on it.
  const economies: EconomyMap = await readMatchEconomies(client,paid);
  const reservations = await reservationsByMatch(client,ids);
  const online = await onlineUsersByMatch(client,ids);
  const confirmed = await confirmedByMatch(client,paid);
  const cancellations = await cancellationsByMatch(client,playing);
  const rooms=new Map<string,GameRoom>();
  for(const row of rows){
    const members=people.get(row.id) ?? [];
    if(row.status!=="lobby" && row.status!=="playing") { rooms.set(row.id,await roomView(client,row,members)); continue; }
    const base=view(row,members);
    if(base.status==="lobby"){
      const room=lobbySchema.parse({...base,confirmedUserIds:Number(row.entry_amount)>0
        ? (confirmed.get(row.id) ?? []).filter(person=>person.user_id===row.owner_id ||
          (person.confirmed_entry_amount!==null && BigInt(person.confirmed_entry_amount)===BigInt(row.entry_amount))).map(person=>person.user_id)
        : [],pendingInvitations:reservations.get(row.id) ?? [],onlineUserIds:online.get(row.id) ?? []});
      room.onlineUserIds!.push(...members.filter(person => person.localControllerId && room.onlineUserIds!.includes(person.localControllerId)).map(person => person.userId));
      rooms.set(row.id,room); continue;
    }
    const room=gameRoomSchema.parse({...base,...(Number(row.entry_amount)>0?economies.get(row.id) ?? {}:{}),
      cancellation: row.status==="playing" ? cancellations.get(row.id) ?? null : null});
    rooms.set(row.id,room);
  }
  return rooms;
}

export async function matchTransaction<T>(pool: Pool, actor: string, sessionHash: string, action: (client: PoolClient, username: string) => Promise<T>, lifecycle = false): Promise<T> {
  const client=await pool.connect();
  try {
    await client.query("begin");
    // Acquire lifecycle locks before account and room locks, including during recovery.
    if (lifecycle) await client.query(matchLifecycleLock);
    const user=await client.query(`select u.username from users u join sessions s on s.user_id=u.id where u.id=$1 and s.token_hash=$2 and u.status='active' and s.expires_at>clock_timestamp() and s.idle_expires_at>clock_timestamp() for update of u,s`,[actor,sessionHash]);
    if (!user.rows[0]) throw new MatchError("UNAUTHENTICATED",401,"Entre novamente.");
    const result=await action(client,user.rows[0].username);
    await client.query("commit"); return result;
  } catch(error) {
    await client.query("rollback");
    if(error instanceof Error && "constraint" in error && error.constraint==="match_open_lobby_owner_game")throw new MatchError("LOBBY_EXISTS",409,"Você já tem uma sala aberta.");
    if(error instanceof Error && error.message==="ILLEGAL_ACTION") throw new MatchError("ILLEGAL_ACTION",409,"Esta ação não está disponível agora.");
    if(error instanceof MatchEconomyError)throw new MatchError(error.code,409,error.message);
    if(error instanceof WalletError)throw new MatchError(error.code,409,"Não foi possível movimentar os Croins. Confira o saldo e tente novamente.");
    throw error;
  } finally { client.release(); }
}
async function read<T>(pool: Pool, action: (client: PoolClient) => Promise<T>) {
  const client=await pool.connect();
  try { await client.query("begin isolation level repeatable read read only"); const result=await action(client); await client.query("commit"); return result; }
  catch(error) { await client.query("rollback"); throw error; } finally { client.release(); }
}
export async function listLobbies(pool: Pool, actor: string | null) {
  return read(pool,async client => {
    const result=await client.query<Row>(`select m.* from game_matches m join games g on g.id=m.game_id where m.status='lobby' and not m.development and not (m.game_slug=any($1::text[])) and g.enabled=true order by m.created_at desc,m.id limit 100`,[continuousMatchGames]);
    const personal=await client.query<Row>(`select m.* from game_matches m where m.status='lobby' and not m.development
      and (m.owner_id=$1 or (not (m.game_slug=any($2::text[])) and exists(select 1 from game_match_players p where p.match_id=m.id and p.user_id=$1)))
      order by m.created_at desc,m.id`,[actor,continuousMatchGames]);
    const active=await client.query<Row>(`select m.* from game_matches m where m.status='playing' and not m.development and not (m.game_slug=any($2::text[])) and exists(select 1 from game_match_players p where p.match_id=m.id and p.controller_id=$1) order by m.created_at,m.id limit 1`,[actor,continuousMatchGames]);
    const all=[...result.rows,...personal.rows,...active.rows];
    const people=await participants(client,all.map(row=>row.id));
    const rooms=await listRoomViews(client,all,people);
    const ownedLobbies=personal.rows.filter(row=>row.owner_id===actor);
    const joined=personal.rows.filter(row=>!continuousMatchGames.includes(row.game_slug));
    const continuousRows = (await client.query<Row & { board_status: "playing" | "finished" | "abandoned" | null }>(`
      select m.*, board.status as board_status from game_matches m join games g on g.id=m.game_id
      left join lateral (select status from game_matches where continuous_room_id=m.id order by created_at desc,id desc limit 1) board on true
      where (not m.development or $2::uuid is not null) and m.status='lobby' and g.enabled and g.deleted_at is null and m.game_slug=any($1::text[])
      order by (m.owner_id=$2) desc,m.created_at desc,m.id limit 100`, [continuousMatchGames,actor])).rows;
    const continuousPeople = await participants(client, continuousRows.map(row => row.id));
    const continuousViews = await listRoomViews(client, continuousRows, continuousPeople);
    const continuousRooms = continuousRows.map(row => ({ room: continuousViews.get(row.id), boardStatus: row.board_status }));
    const canDiscoverTests=actor ? await isGameTester(client,actor) : false;
    const testRows=actor?(await client.query<Row>("select m.* from game_matches m where m.development and m.status='lobby' and ($2 or (m.game_slug<>'hexisland' and (m.owner_id=$1 or exists(select 1 from game_match_players p where p.match_id=m.id and p.user_id=$1)))) order by (m.owner_id=$1) desc,m.created_at desc,m.id limit 100",[actor,canDiscoverTests])).rows:[];
    const testPeople=await participants(client,testRows.map(r=>r.id));
    const testRoomViews=await listRoomViews(client,testRows,testPeople);
    const testLobbies=testRows.map(row=>testRoomViews.get(row.id)).filter((room): room is GameRoom=>!!room);
    const running=actor?(await client.query<Row>("select m.*,coalesce(room.code,m.code) as code from game_matches m left join game_matches room on room.id=m.continuous_room_id where m.development and (m.continuous_room_id is null or (m.game_slug='spyfall' and m.rules_version=$2)) and m.status='playing' and ($3 or (m.game_slug<>'hexisland' and (m.owner_id=$1 or exists(select 1 from game_match_players p where p.match_id=m.id and p.user_id=$1)))) order by (m.owner_id=$1) desc,m.created_at desc,m.id limit 100",[actor,spyfallTableRulesVersion,canDiscoverTests])).rows:[];
    const runningPeople=await participants(client,running.map(r=>r.id));
    const testMatches=running.map(row=>{
      // Hexisland stores a turn counter; its driver derives the round for the public view.
      const round = row.game_slug === "hexisland" ? resolveDriver(row).project(row.state).round
        : isSpyfallTable(row) ? 1 : (row.state as {round:number}).round;
      return {development:true,bots:row.bots,onlyBots:row.only_bots,id:row.id,code:row.code,game:row.game_slug,hostId:row.owner_id,rulesVersion:row.rules_version,version:row.version,capacity:row.capacity,options:row.options,entryAmount:0,status:"playing",round,controllerIds:[],participants:runningPeople.get(row.id) ?? []};
    });
    const tests=actor?(await client.query(`select m.owner_id as "hostId",coalesce(room.code,m.code) as code,m.game_slug as game,m.status
      from game_matches m left join game_matches room on room.id=m.continuous_room_id
      where m.development and (m.continuous_room_id is null or (m.game_slug='spyfall' and m.rules_version=$2)) and m.status in ('lobby','playing')
        and (m.game_slug<>'hexisland' or $3)
        and (m.owner_id=$1 or exists(select 1 from game_match_players p where p.match_id=m.id and p.user_id=$1))
      order by m.created_at desc limit 100`,[actor,spyfallTableRulesVersion,canDiscoverTests])).rows:[];
    const dixitPlayerLimit = await publishedDixitPlayerLimit(client);
    return lobbyListSchema.parse({ continuousRooms, dixitPlayerLimit, ownedLobbies:ownedLobbies.map(row=>rooms.get(row.id)),testMatches,testLobbies,tests,items:result.rows.map(row=>rooms.get(row.id)), joined:joined.map(row=>rooms.get(row.id)), owned:ownedLobbies[0]?rooms.get(ownedLobbies[0].id):null, active:active.rows[0]?rooms.get(active.rows[0].id):null });
  });
}
export async function listMatches(pool: Pool, _actor: string | null) {
  // Public listing is independent of the caller's participation.
  void _actor;
  return read(pool,async client=>{
    const rows=await client.query<Omit<Row, "state"> & { round: number; controller_ids: string[] }>(`select m.id,m.code,m.game_slug,m.owner_id,m.rules_version,m.version,m.capacity,m.options,m.entry_amount,m.casual,
      case when m.game_slug='hexisland' then 1 + (m.state->'game'->>'turnNumber')::int / jsonb_array_length(m.state->'game'->'players')
        else (m.state->>'round')::int end as round,
      array(select distinct p.controller_id from game_match_players p where p.match_id=m.id and p.controller_id is not null) as controller_ids
      from game_matches m where m.status='playing' and not m.development and not (m.game_slug=any($1::text[])) order by m.updated_at desc,m.id limit 100`,[continuousMatchGames]);
    const people=await participants(client,rows.rows.map(row=>row.id));
    return matchListSchema.parse({ items:rows.rows.map(row=>({
      id:row.id,code:row.code,game:row.game_slug,hostId:row.owner_id,rulesVersion:row.rules_version,
      ...(row.casual ? { casual: true } : {}),entryAmount:Number(row.entry_amount),version:row.version,capacity:row.capacity,options:row.options,status:"playing",round:row.round,
      controllerIds:row.controller_ids,participants:people.get(row.id) ?? [],
    })) });
  });
}
/** Account-only navigation data: never send cards, legal actions or private state. */
export async function listPersonalMatches(pool: Pool, actor: string) {
  return read(pool, async client => {
    const rows = await client.query<Row & { game_name: string; seat: number | null; controller_id: string | null }>(`
      select m.*,g.name as game_name,p.seat,p.controller_id,coalesce(room.code,m.code) as code
      from game_matches m join games g on g.id=m.game_id
      left join game_match_players p on p.match_id=m.id and p.user_id=$1
      left join game_matches room on room.id=m.continuous_room_id
      where (m.continuous_room_id is null or (m.game_slug='spyfall' and m.rules_version=$2)) and m.status in ('lobby','playing') and
        (p.controller_id=$1 or (m.owner_id=$1 and (m.status='lobby' or m.only_bots)))
        and (not m.development or m.game_slug<>'hexisland' or $3)
      order by m.created_at,m.id`, [actor,spyfallTableRulesVersion,await isGameTester(client,actor)]);
    const people = await participants(client, rows.rows.map(row => row.id));
    return personalMatchesSchema.parse({ items: rows.rows.map(row => {
      const members = people.get(row.id) ?? [];
      const emptySeats = Array.from({ length:12 }, (_, seat) => seat).filter(seat => !members.some(person => person.seat === seat));
      // participants() is ordered by join time, not by seat. Never index the
      // array by seat: seats can have gaps after a participant leaves.
      const roster = row.status === "playing"
        ? resolveDriver(row).summarize(resolveDriver(row).projectFor(row.state, null)).map((player, seat) => {
          const member = members.find(person => person.seat === seat);
          return { userId:member?.userId ?? null, seat, username:member?.username ?? player.name,
            displayName:member?.displayName || player.name, avatarUrl:member?.avatarUrl ?? null, ...(member?.equippedHatUrl ? { equippedHatUrl: member.equippedHatUrl } : {}), bot:player.bot };
        })
        : [...members.map(person => ({ userId:person.userId, seat:person.seat, username:person.username,
            displayName:person.displayName || person.username, avatarUrl:person.avatarUrl, ...(person.equippedHatUrl ? { equippedHatUrl: person.equippedHatUrl } : {}), bot:person.bot ?? false })),
          ...emptySeats.slice(0, row.bots ?? 0).map((seat, index) => ({ userId:null, seat, username:`Bot ${index+1}`,
            displayName:`Bot ${index+1}`, avatarUrl:null, bot:true }))].sort((a, b) => a.seat - b.seat);
      let yourTurn = false;
      let turnKey: string | null = null;
      if (row.status === 'playing' && row.controller_id === actor && row.seat !== null && !row.only_bots) {
        const driver=resolveDriver(row);
        const decision=driver.decisionFor ? driver.decisionFor(row.state,row.seat) : driver.decision(row.state);
        yourTurn=decision?.seat===row.seat;
        if(yourTurn)turnKey=decision!.key;
      }
      return { code: row.code, game: row.game_slug, gameName: row.game_name, status: row.status,
        development: row.development, lobbyExpiresAt:row.status==="lobby" && !row.development && !getGameDefinition(row.game_slug)?.continuous && row.owner_id===actor?row.lobby_expires_at.toISOString():null, yourTurn, turnKey, participants: roster };
    }) });
  });
}
export async function getRoomSync(pool: Pool, actor: string | null, code: string, afterVersion=0, sessionHash?: string) {
  return read(pool,async client=>{
    const found=await client.query<Row>("select * from game_matches where code=$1",[code]); let row=found.rows[0];
    if(!row || (row.game_slug === "spyfall" && !isSpyfallTable(row)) || (row.status==="abandoned" && row.state===null)) throw new MatchError("NOT_FOUND",404,"Sala encerrada ou não encontrada.");
    await authorizeRoomAccess(client,row,actor);
    row = { ...await currentSpyfallMatch(client, row), code };
    const people=(await participants(client,[row.id])).get(row.id) ?? [];
    const driver=resolveDriver(row);
    if (driver.membership && row.status === "lobby") {
      const board = await latestBoard(client, row.id);
      const boardPeople = board ? (await participants(client, [board.id])).get(board.id) ?? [] : [];
      const member = people.some(person => person.userId === actor) && boardPeople.find(person => person.userId === actor);
      const seat = member && board?.status === "playing" && driver.human(board.state, member.seat) ? member.seat : null;
      return gameRoomSyncSchema.parse({ room: await roomView(client, row, people),
        board: board ? await roomView(client, board, boardPeople, seat) : null, frames: [], reset: true });
    }
    const member=people.find(p=>p.userId===actor);
    const seat=member && row.state!==null && row.status!=="abandoned" && driver.human(row.state,member.seat)?member.seat:null;
    const localSeats = (row.casual || isSpyfallTable(row)) && row.status === "playing" && actor && sessionHash
      ? (await client.query<{ seat: number }>("select seat from game_match_players where match_id=$1 and controller_id=$2 and local_session_hash=$3 and kind='guest' order by seat",
        [row.id, actor, sessionHash])).rows.map(person => person.seat) : [];
    const controlledSeats = [...(seat === null ? [] : [seat]), ...localSeats];
    let projectedSeat = localSeats.length ? null : seat;
    if (row.casual && localSeats.length) {
      const firstDecision = driver.decision(row.state)?.seat;
      projectedSeat = firstDecision !== undefined && controlledSeats.includes(firstDecision)
        ? firstDecision
        : controlledSeats.find(candidate => driver.decisionFor?.(row.state, candidate)?.seat === candidate) ?? null;
    }
    const room=await roomView(client,row,people,projectedSeat);
    if (row.casual && room.status === "playing" && controlledSeats.length) room.controlledSeats = controlledSeats;
    if (localSeats.length && room.status === "playing" && "clock" in room.state) {
      room.state.localSeats = localSeats;
      room.state.localVoted = people.filter(person => person.userId === actor || localSeats.includes(person.seat))
        .filter(person => {
          const projection = driver.projectFor(row.state, person.seat);
          return "clock" in projection && projection.voted;
        }).map(person => person.seat);
    }
    if(driver.snapshotOnly)return gameRoomSyncSchema.parse({room,frames:[],reset:true});
    if(room.status==="lobby" || afterVersion===0 || afterVersion>row.version) return gameRoomSyncSchema.parse({ room,frames:[],reset:true });
    const events=await client.query<{ event: unknown }>("select event from game_match_events where match_id=$1 and version>$2 and version<=$3 order by version limit 1001",[row.id,afterVersion,row.version]);
    const frames=events.rows.map(event=>event.event);
    const parsed=gameRoomSyncSchema.parse({ room,frames,reset:false });
    const continuous=parsed.frames.every((frame,index)=>frame.version===afterVersion+index+1) && afterVersion+parsed.frames.length===row.version && parsed.frames.length<=1000;
    return continuous ? parsed : gameRoomSyncSchema.parse({ room,frames:[],reset:true });
  });
}
export async function getMatch(pool: Pool, actor: string | null, code: string, sessionHash?: string) {
  const room=(await getRoomSync(pool,actor,code,0,sessionHash)).room;
  if(room.status==="abandoned")throw new MatchError("NOT_FOUND",404,"Partida encerrada.");
  return room;
}
export async function getFinishedMatchReplay(pool: Pool, actor: string | null, code: string, offset: number, limit: number) {
  const row = await read(pool, async client => {
    const found = await client.query<RoomAccess & { game_id: string }>(`
      select id,game_id,game_slug,owner_id,status,development,beta,continuous_room_id
      from game_matches where code=$1 and status='finished'`, [code]);
    const source = found.rows[0];
    if (!source || !getGameDefinition(source.game_slug)?.replay || continuousMatchGames.includes(source.game_slug) || source.game_slug === "spyfall")
      throw new MatchError("NOT_FOUND", 404, "Partida concluída não encontrada.");
    await authorizeRoomAccess(client, source, actor);
    return source;
  });
  return readMatchReplay(pool, row.game_id, row.id, offset, limit);
}
export async function createMatch(pool: Pool, actor: string, sessionHash: string, input: CreateMatch) {
  return createLobby(pool, actor, sessionHash, createMatchSchema.parse(input));
}

export function proposeRematch(pool: Pool, actor: string, sessionHash: string, code: string, requestId: string) {
  return createLobby(pool, actor, sessionHash, { requestId, sourceCode: code });
}

function createLobby(pool: Pool, actor: string, sessionHash: string, request: CreateMatch | { requestId: string; sourceCode: string }) {
  return matchTransaction(pool,actor,sessionHash,async(client,username)=>{
    const payloadHash=hash(request);
    const previous=await client.query("select creation_hash,creation_response from game_matches where created_by=$1 and creation_request_id=$2",[actor,request.requestId]);
    if(previous.rows[0]) {
      if(previous.rows[0].creation_hash!==payloadHash) throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Este pedido já foi usado com outra configuração.");
      const lobby = lobbySchema.parse(readLobbyReceipt(previous.rows[0].creation_response));
      if (lobby.development) await requireGameTester(client,actor);
      const hat = await readEquippedHat(client, actor);
      return { ...lobby, participants: lobby.participants.map(person => person.userId === actor ? { ...person, ...hat } : person) };
    }

    let input: CreateMatch;
    let source: Row | undefined;
    if ("sourceCode" in request) {
      const found = await client.query<Row>(
        "select * from game_matches where code=$1 and status='finished' for share",
        [request.sourceCode],
      );
      source = found.rows[0];
      if (!source || continuousMatchGames.includes(source.game_slug) || source.game_slug === "spyfall")
        throw new MatchError("REMATCH_UNAVAILABLE", 409, "A revanche exige uma partida concluída.");
      await authorizeRoomAccess(client, source, actor);
      const played = await client.query("select 1 from game_match_players where match_id=$1 and user_id=$2", [source.id, actor]);
      const driver = resolveDriver(source);
      const playerCount = driver.project(driver.parse(source.state)).players.length;
      const capacity = rematchCapacity(source.game_slug, source.options, source.capacity, playerCount, !!played.rowCount);
      if (capacity === null)
        throw new MatchError("PLAYER_ONLY", 403, "A mesa jogou com o máximo de jogadores. Somente quem participou pode propor a revanche.");
      input = createMatchSchema.parse({
        requestId: request.requestId, game: source.game_slug, capacity, options: source.options,
        entryAmount: Number(source.entry_amount), development: source.development, ...(source.casual ? { casual: true } : {}), bots: source.bots,
      });
    } else input = request;

    if(input.development)await requireGameTester(client,actor);
    const definition=getGameDefinition(input.game)!,driver=gameDriver(input.game);
    const beta=!input.development && !input.casual && definition.beta === true;
    if(definition.developmentOnly && !input.development)throw new MatchError("DEVELOPMENT_ONLY",403,"Este jogo está disponível apenas para testes.");
    if (input.casual && (!definition.casual || input.development || input.entryAmount || input.bots || input.onlyBots))
      throw new MatchError("CASUAL_CONFIGURATION",400,"Configure os participantes pelo lobby. Salas casuais são gratuitas.");
    if (definition.casual?.only && !input.casual && !input.development)
      throw new MatchError("CASUAL_ONLY",400,"Este jogo está disponível no modo Casual.");
    if("bots" in definition && definition.bots === false && (input.bots || input.onlyBots))throw new MatchError("INVALID_INPUT",400,"Este jogo exige pessoas reais.");
    if(!input.development && (input.bots || input.onlyBots))throw new MatchError("INVALID_INPUT",400,"Bots de teste exigem uma partida de teste.");
    if(input.development && input.entryAmount)throw new MatchError("TEST_ECONOMY",400,"Partidas de teste não movimentam Croins.");
    const max=definition.maxPlayers(input.options);
    if(input.capacity>max || input.bots+(input.onlyBots?0:1)>input.capacity)throw new MatchError("INVALID_INPUT",400,"Confira a quantidade de jogadores e bots.");
    definition.options.parse(input.options);
    if(input.entryAmount && (beta || !definition.croins))throw new MatchError("ECONOMY_UNAVAILABLE",400,"Este jogo não aceita Croins.");
    if(!input.development) {
      const owned=await client.query("select 1 from game_matches where owner_id=$1 and status='lobby' and not development limit 1",[actor]);
      if(owned.rowCount)throw new MatchError("LOBBY_EXISTS",409,"Você já tem uma sala aberta.");
    }
    const catalog=await client.query("select id from games where module_id=$1 and enabled=true and deleted_at is null for share",[input.game]);
    if(!catalog.rows[0]) throw new MatchError("NOT_FOUND",404,"Jogo indisponível.");
    await checkLobbyCapacity(client,input.game,input.capacity);
    const id=randomUUID(),code=randomBytes(6).toString("hex").toUpperCase();
    const account=await client.query("select display_name,avatar_key from users where id=$1",[actor]);
    const host={ userId:actor,username,displayName:account.rows[0].display_name,avatarUrl:avatarUrl(account.rows[0].avatar_key),seat:0 };
    const response=lobbySchema.parse({ development:input.development,...(beta ? { beta: true } : {}),...(input.casual ? { casual: true } : {}),bots:input.bots,onlyBots:input.onlyBots, confirmedUserIds:input.entryAmount>0?[actor]:[],entryAmount:input.entryAmount ?? 0,id,code,game:input.game,rulesVersion:driver.rulesVersion,version:1,status:"lobby",state:null,hostId:actor,capacity:input.capacity,options:input.options,participants:input.onlyBots?[]:[host] });
    await client.query(`insert into game_matches(id,code,game_id,game_slug,owner_id,created_by,rules_version,version,status,state,capacity,options,creation_request_id,creation_hash,creation_response,entry_amount,development,bots,only_bots,beta,casual) values($1,$2,$3,$4,$5,$5,$6,1,'lobby',null,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,[id,code,catalog.rows[0].id,input.game,actor,driver.rulesVersion,input.capacity,JSON.stringify(input.options),input.requestId,payloadHash,JSON.stringify(response),input.entryAmount ?? 0,input.development,input.bots,input.onlyBots,beta,!!input.casual]);
    if(input.onlyBots)await client.query("select pg_notify('croebet_matches',$1)",[JSON.stringify({kind:"account",userId:actor})]);
    if(!input.onlyBots)await client.query("insert into game_match_players(match_id,seat,user_id,controller_id,name,kind) values($1,0,$2,$2,$3,'user')",[id,actor,username]);
    if (source && !input.onlyBots) {
      await client.query(`insert into game_match_invitations(match_id,sender_id,recipient_id,expires_at)
        select distinct $1::uuid,$2::uuid,p.user_id,statement_timestamp()+($4 * interval '1 millisecond')
        from game_match_players p join users u on u.id=p.user_id
        where p.match_id=$3 and p.user_id<>$2 and u.status='active' and (not $5 or u.role=any($6::text[]))`,
        [id,actor,source.id,lobbyInvitationDurationMs,source.development && source.game_slug === "hexisland",gameTestRoles]);
      if (input.casual) {
        await client.query(`insert into game_match_players(match_id,seat,controller_id,name,kind,local_session_hash,bot_difficulty)
          select $1, row_number() over(order by seat), controller_id,name,kind,local_session_hash,bot_difficulty
          from game_match_players where match_id=$2 and (
            (kind='bot' and user_id is null) or (kind='guest' and controller_id=$3 and local_session_hash=$4)
          )`, [id,source.id,actor,sessionHash]);
        response.participants = (await participants(client,[id])).get(id) ?? [];
      }
      response.pendingInvitations = await reservations(client,id);
      await client.query("update game_matches set creation_response=$2 where id=$1", [id,JSON.stringify(response)]);
    }
    const hat = await readEquippedHat(client, actor);
    return { ...response, participants: response.participants.map(person => person.userId === actor ? { ...person, ...hat } : person) };
  }, true);
}
async function recordFrames(client: PoolClient, id: string, frames: Frame[]) {
  for(const frame of frames) await client.query("insert into game_match_events(match_id,version,event) values($1,$2,$3)",[id,frame.version,JSON.stringify(frame)]);
}
async function replaceParticipant(client: PoolClient, row: Row, people: MatchParticipant[], seat: number) {
  if(isSpyfallTable(row))throw new MatchError("HUMANS_REQUIRED",409,"Pause a mesa para aguardar a reconexão ou solicite o encerramento. Spyfall não substitui pessoas por bots.");
  const driver=resolveDriver(row);
  const before=driver.project(driver.parse(row.state));
  let state=driver.parse(row.state);
  let version=row.version;
  const target=people.find(person=>person.seat===seat);
  const removed = row.casual && target
    ? [seat, ...people.filter(person=>person.localControllerId===target.userId).map(person=>person.seat)]
    : [seat];
  const replacements: Frame[] = [];
  for (const removedSeat of removed) {
    state=driver.replace(state,removedSeat);
    replacements.push({ action: { type:"replace", seat:removedSeat }, state:driver.project(state), version:++version });
  }
  await client.query("update game_match_players set controller_id=null,kind='bot',local_session_hash=null where match_id=$1 and seat=any($2::int[])",[row.id,removed]);
  const humans=people.filter(person=>driver.human(state,person.seat));
  if(!humans.some(person=>person.userId===row.owner_id) && humans.length)row.owner_id=(row.casual ? humans.find(person=>!person.localControllerId) ?? humans[0] : humans[0]).userId;
  // Development bots finish automatically even after the last human leaves.
  const result=humans.length || row.development ? execute(driver,state,version) : {state,version,frames:[],status:"abandoned" as const};
  return {...result,before,frames:[...replacements,...result.frames.map(frame=>({...frame,action:driver.eventAction(frame.action)}))]};
}
export async function kickMatch(pool: Pool, actor: string, sessionHash: string, code: string, input: KickMatch) {
  return matchTransaction(pool,actor,sessionHash,async client=>{
    const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]);const row=found.rows[0];
    if(!row)throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
    const driver=resolveDriver(row);
    if (driver.membership) throw new MatchError("ACTION_UNAVAILABLE", 409, "As pessoas entram e saem livremente nesta sala.");
    if(!gameDefinitions[row.game_slug].kickDuringPlay && row.status!=="lobby")throw new MatchError("LOBBY_CLOSED",409,"Só é possível remover jogadores no lobby deste jogo.");
    if(row.development && row.game_slug === "hexisland")await requireGameTester(client,actor);
    const payloadHash=hash({actor,kind:"kick",input});
    const receipt=await client.query("select payload_hash,response from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",[row.id,actor,input.commandId]);
    if(receipt.rows[0]){if(receipt.rows[0].payload_hash!==payloadHash)throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Comando já utilizado.");return gameRoomSchema.parse(readLobbyReceipt(receipt.rows[0].response));}
    if(row.owner_id!==actor)throw new MatchError("HOST_ONLY",403,"Somente o host pode expulsar participantes.");
    if(row.version!==input.expectedVersion || !["lobby","playing"].includes(row.status))throw new MatchError("VERSION_CONFLICT",409,"A sala mudou. Confira os participantes e tente novamente.");
    const people=(await participants(client,[row.id])).get(row.id) ?? [];
    const target=people.find(person=>person.userId===input.targetUserId);
    const reserved=!target && row.status==="lobby" && (await reservations(client,row.id)).some(p=>p.userId===input.targetUserId);
    if((!target && !reserved) || input.targetUserId===actor || (row.casual && (target?.bot || target?.localControllerId)))throw new MatchError("INVALID_TARGET",409,"Escolha outro participante da sala.");
    await checkCancellationDeadline(client,row);
    let currentPeople=people;
    if(row.status==="lobby"){
      await client.query("delete from game_match_invitations where match_id=$1 and recipient_id=$2",[row.id,input.targetUserId]);
      await client.query("delete from game_match_players where match_id=$1 and (coalesce(user_id,id)=$2 or controller_id=$2)",[row.id,input.targetUserId]);
      currentPeople=people.filter(person=>person.userId!==input.targetUserId && person.localControllerId!==input.targetUserId);row.version++;
    }else{
      if(!target || !driver.human(row.state,target.seat))throw new MatchError("INVALID_TARGET",409,"Um bot já controla esta vaga.");
      const result=await replaceParticipant(client,row,people,target.seat);
      row.state=result.state;row.version=result.version;row.status=result.status;
      await recordFrames(client,row.id,result.frames);
    }
    await client.query("update game_matches set owner_id=$2,version=$3,status=$4,state=$5,updated_at=clock_timestamp() where id=$1",[row.id,row.owner_id,row.version,row.status,row.state===null?null:JSON.stringify(row.state)]);
    if(!row.development && row.state!==null)await settleMatch(client,row.id,row.code,row.status,driver.outcome(row.state));
    const response=await roomView(client,row,currentPeople);
    await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",[row.id,actor,input.commandId,payloadHash,JSON.stringify(response)]);
    return response;
  }, true);
}
type LobbyAction = "join"|"leave"|"close"|"start"|"update"|"confirm-entry"|"keep-open"|"reset-board"|"choose-team"|"choose-master"|"set-master-slots";
type LobbyInput = { commandId: string; expectedVersion?: number; entryAmount?: number; masterSlots?: number; guessSeconds?: number | null; team?: CodenamesTeam | null; claim?: boolean } | UpdateLobby;
export async function lobbyAction(pool: Pool, actor: string, sessionHash: string, code: string, kind: LobbyAction, input: LobbyInput) {
  return matchTransaction(pool,actor,sessionHash,async(client)=>{
    const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]); const row=found.rows[0];
    if(!row) throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
    if(row.development && row.game_slug === "hexisland")await authorizeRoomAccess(client,row,actor);
    if(kind === "start" && row.game_slug === "hexisland" && !row.development)
      throw new MatchError("DEVELOPMENT_ONLY",403,"Este jogo está disponível apenas para testes.");
    const payloadHash=hash({actor,kind,input});
    const receipt=await client.query("select payload_hash,response from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",[row.id,actor,input.commandId]);
    if(receipt.rows[0]) { if(receipt.rows[0].payload_hash!==payloadHash) throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Comando já utilizado."); return lobbyActionResultSchema.parse(readLobbyReceipt(receipt.rows[0].response)); }
    const driver=resolveDriver(row),definition=gameDefinitions[row.game_slug];
    if (kind === "start" && isSpyfallTable(row) && !row.continuous_room_id && row.status === "finished") {
      const response = await restartSpyfall(client, row, actor, input.expectedVersion);
      await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",
        [row.id,actor,input.commandId,payloadHash,JSON.stringify(response)]);
      return response;
    }
    if(row.status!=="lobby") throw new MatchError("LOBBY_CLOSED",409,"Esta sala não está mais aberta.");
    if ((kind === "reset-board" || kind === "choose-team" || kind === "choose-master" || kind === "set-master-slots" || "masterSlots" in input) && !driver.membership) throw new MatchError("ACTION_UNAVAILABLE",409,"Esta sala não tem tabuleiros contínuos.");
    if (driver.membership) {
      const response = await continuousLobbyAction(client, row, driver, actor, kind, input);
      await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",
        [row.id,actor,input.commandId,payloadHash,JSON.stringify(response)]);
      return response;
    }

    if(kind!=="close" && !row.casual)await client.query("delete from game_match_players where match_id=$1 and user_id is null and (kind<>'guest' or controller_id is null)",[row.id]);
    const people=(await participants(client,[row.id])).get(row.id) ?? [];
    const member=people.find(person=>person.userId===actor);
    if(row.development && ["start","update"].includes(kind))await requireGameTester(client,actor);
    if(!row.development && row.lobby_expires_at.getTime()<=Date.now() && kind!=="leave" && kind!=="close")throw new MatchError("LOBBY_CLOSED",409,"Este lobby expirou. Crie uma nova sala.");
    let closedReason: "host-closed"|"no-eligible-host"|null=null;
    if(kind==="keep-open") {
      if(row.owner_id!==actor)throw new MatchError("HOST_ONLY",403,"Somente o host pode manter a sala aberta.");
      const renewed=await client.query<{lobby_expires_at:Date}>("update game_matches set lobby_expires_at=clock_timestamp()+interval '32 minutes' where id=$1 returning lobby_expires_at",[row.id]);
      row.lobby_expires_at=renewed.rows[0].lobby_expires_at; row.version++;
    } else if(kind==="join") {
      if(!row.development || row.game_slug !== "hexisland")await authorizeRoomAccess(client,row,actor);
      if(row.development && row.only_bots)throw new MatchError("TEST_BOTS_ONLY",403,"Esta partida é apenas de bots.");
      const enabled=await client.query("select 1 from games where id=$1 and enabled=true for share",[row.game_id]);
      if(!enabled.rows[0]) throw new MatchError("NOT_FOUND",404,"Jogo indisponível.");
      if(!member) {
        const occupied=people.length+(row.bots ?? 0)+(await reservations(client,row.id)).filter(p=>p.userId!==actor).length;
        if(occupied>=row.capacity) throw new MatchError("LOBBY_FULL",409,"Esta sala está lotada.");
        await checkLobbyCapacity(client,row.game_slug,occupied+1);
        const seat=Array.from({length:row.capacity},(_,i)=>i).find(index=>!people.some(person=>person.seat===index))!;
        await client.query("insert into game_match_players(match_id,seat,user_id,controller_id,name,kind,confirmed_entry_amount,joined_at) select $1,$2,id,id,username,'user',nullif($4::bigint,0),clock_timestamp() from users where id=$3",[row.id,seat,actor,row.entry_amount]);
        row.version++;
      }
      await client.query("delete from game_match_invitations where match_id=$1 and recipient_id=$2",[row.id,actor]);
    } else if(kind==="confirm-entry") {
      if(!member)throw new MatchError("NOT_A_PARTICIPANT",403,"Entre na sala para confirmar a entrada.");
      if(row.version!==input.expectedVersion || Number(row.entry_amount)!==input.entryAmount || !input.entryAmount)throw new MatchError("VERSION_CONFLICT",409,"O valor ou a sala mudou. Confira e confirme novamente.");
      await client.query("update game_match_players set confirmed_entry_amount=$3 where match_id=$1 and user_id=$2",[row.id,actor,input.entryAmount]);
      row.version++;
    } else if(kind==="leave") {
      if(!member && !(row.development && row.owner_id===actor)) throw new MatchError("NOT_FOUND",404,"Você não está nesta sala.");
      await client.query("delete from game_match_players where match_id=$1 and (user_id=$2 or (kind='guest' and controller_id=$2))",[row.id,actor]);
      await client.query("delete from match_presence where match_id=$1 and user_id=$2",[row.id,actor]);
      row.version++;
      if(row.owner_id===actor){
        const next=await client.query<{user_id:string}>(`select p.user_id from game_match_players p
          join users u on u.id=p.user_id and u.status='active'
          where p.match_id=$1 and p.kind='user' and p.controller_id=p.user_id
          and (not $2::boolean or u.role=any($3::text[]))
          and ($2::boolean or not exists(select 1 from game_matches owned where owned.owner_id=p.user_id and owned.status='lobby' and not owned.development))
          order by p.joined_at,p.seat limit 1`,[row.id,row.development,gameTestRoles]);
        if(next.rows[0])row.owner_id=next.rows[0].user_id;
        else closedReason="no-eligible-host";
      }
    } else if(kind==="close") {
      if(row.owner_id!==actor)throw new MatchError("HOST_ONLY",403,"Somente o host pode encerrar a sala.");
      if(row.version!==input.expectedVersion)throw new MatchError("VERSION_CONFLICT",409,"A sala mudou. Confira os participantes e tente novamente.");
      closedReason="host-closed";
      row.version++;
    } else if (kind==="update") {
      if(row.owner_id!==actor) throw new MatchError("HOST_ONLY",403,"Somente o host pode alterar a sala.");
      const settings=updateLobbySchema.parse(input);
      if(row.version!==settings.expectedVersion) throw new MatchError("VERSION_CONFLICT",409,"A sala mudou. Confira os participantes e tente novamente.");
      if(Number(row.entry_amount)!==settings.entryAmount)await client.query("update game_match_players set confirmed_entry_amount=$2 where match_id=$1",[row.id,settings.entryAmount>0 && settings.entryAmount<Number(row.entry_amount)?settings.entryAmount:null]);
      if((row.beta || row.casual) && settings.entryAmount)throw new MatchError("ECONOMY_UNAVAILABLE",400,"Esta sala é gratuita.");
      if(row.development && settings.entryAmount)throw new MatchError("TEST_ECONOMY",400,"Partidas de teste não movimentam Croins.");
      definition.options.parse(settings.options);
      if(settings.capacity<definition.minPlayers || settings.capacity>definition.maxPlayers(settings.options))throw new MatchError("INVALID_INPUT",400,"Quantidade inválida para este modo.");
      await checkLobbyCapacity(client,row.game_slug,settings.capacity);
      if(settings.entryAmount && !definition.croins)throw new MatchError("ECONOMY_UNAVAILABLE",400,"Este jogo não aceita Croins.");
      const invited=await reservations(client,row.id);
      if (row.casual && settings.capacity < people.length + invited.length)
        throw new MatchError("LOBBY_FULL",409,"Libere as vagas ocupadas antes de reduzir a capacidade.");
      // Match the lobby's order (people, invitations, bots), always retaining
      // the host even if ownership changed after the original host left.
      const retained=[...people.filter(person=>person.userId===row.owner_id),...people.filter(person=>person.userId!==row.owner_id)].slice(0,settings.capacity);
      const removed=people.filter(person=>!retained.some(kept=>kept.userId===person.userId)).map(person=>person.userId);
      const retainedInvitations=invited.slice(0,settings.capacity-retained.length);
      const removedInvitations=invited.slice(retainedInvitations.length).map(person=>person.userId);
      if(removed.length)await client.query("delete from game_match_players where match_id=$1 and coalesce(user_id,id)=any($2::uuid[])",[row.id,removed]);
      if(removed.length || removedInvitations.length)await client.query("delete from game_match_invitations where match_id=$1 and recipient_id=any($2::uuid[])",[row.id,[...removed,...removedInvitations]]);
      if(settings.capacity<row.capacity && people.length){
        const keptIds=people.filter(person=>!removed.includes(person.userId)).map(person=>person.userId);
        // Move out of the occupied range before compacting to avoid unique-seat
        // collisions when earlier departures left gaps in the lobby.
        await client.query("update game_match_players set seat=seat+$2 where match_id=$1",[row.id,Math.max(...people.map(person=>person.seat))+1]);
        await client.query("update game_match_players p set seat=kept.position-1 from unnest($2::uuid[]) with ordinality as kept(user_id,position) where p.match_id=$1 and coalesce(p.user_id,p.id)=kept.user_id",[row.id,keptIds]);
      }
      row.bots=Math.min(row.bots,settings.capacity-retained.length-retainedInvitations.length);
      row.entry_amount=String(settings.entryAmount);
      row.capacity=settings.capacity; row.options=settings.options; row.version++;
    } else {
      if(row.owner_id!==actor) throw new MatchError("HOST_ONLY",403,"Somente o host pode iniciar a partida.");
      if(row.version!==input.expectedVersion) throw new MatchError("VERSION_CONFLICT",409,"A sala mudou. Confira os participantes e tente novamente.");
      if(people.length+(row.bots ?? 0)<definition.minPlayers) throw new MatchError("NOT_ENOUGH_PLAYERS",409,`A sala precisa de pelo menos ${definition.minPlayers} jogadores.`);
      if (!isSpyfallTable(row)) {
        if ((await reservations(client,row.id)).length)
          throw new MatchError("INVITATIONS_PENDING",409,"Aguarde todos os convidados entrarem ou remova suas vagas.");
        const onlineIds = people.filter(person => !person.bot && !person.localControllerId).map(person => person.userId);
        const online=await client.query("select count(distinct user_id)::int total from match_presence where match_id=$1 and expires_at>clock_timestamp() and user_id=any($2::uuid[])",[row.id,onlineIds]);
        if (online.rows[0].total!==onlineIds.length)
          throw new MatchError("PLAYERS_OFFLINE",409,"Todos os participantes precisam estar online na sala para iniciar.");
      }
      const ready=await client.query("select count(*)::int as total from game_match_players p join users u on u.id=p.controller_id and u.status='active' where p.match_id=$1",[row.id]);
      if(ready.rows[0].total!==people.filter(person=>!person.bot).length) throw new MatchError("PLAYER_UNAVAILABLE",409,"Há um participante indisponível nesta sala.");
      const enabled=await client.query("select 1 from games where id=$1 and enabled=true for share",[row.game_id]);
      if(!enabled.rows[0]) throw new MatchError("NOT_FOUND",404,"Jogo indisponível.");
      if(Number(row.entry_amount)>0){
        const confirmed=await client.query("select count(*)::int total from game_match_players where match_id=$1 and (confirmed_entry_amount=$2 or user_id=$3)",[row.id,row.entry_amount,row.owner_id]);
        if(confirmed.rows[0].total!==people.length)throw new MatchError("ENTRY_NOT_CONFIRMED",409,"Todos os participantes precisam confirmar o valor da entrada.");
      }
      if (row.casual && (await client.query(
        "select 1 from game_match_players where match_id=$1 and kind='guest' and local_session_hash<>$2",
        [row.id,sessionHash])).rows.length)
        throw new MatchError("LOCAL_SESSION_REQUIRED",409,"Inicie pelo aparelho que adicionou os jogadores locais ou remova essas vagas.");
      let setup: GameSetup = {
        onlyBots: row.only_bots,
        setup: [
          ...people.map(person => ({
            name: person.displayName || person.username,
            kind: person.bot ? "normal" as const : "human" as const,
            ...(person.difficulty ? { difficulty: person.difficulty } : {}),
          })),
          ...Array.from({ length: row.bots ?? 0 }, (_, index) => ({ name: `Bot ${index + 1}`, kind: "normal" as const })),
        ],
        options: row.options,
      };
      try {
        if (driver.prepareSetup) setup = await driver.prepareSetup(client, setup);
      } catch (error) {
        if (error instanceof SetupUnavailable) throw new MatchError(error.code, 409, error.message);
        throw error;
      }
      await client.query("update game_match_players set seat=seat+100 where match_id=$1",[row.id]);
      for(const [index,person] of people.entries()) { await client.query("update game_match_players set seat=$3 where match_id=$1 and coalesce(user_id,id)=$2",[row.id,person.userId,index]); person.seat=index; }
      if(!row.development && !row.beta && !row.casual)await fundMatch(client,row.id,row.code,Number(row.entry_amount),people);
      const initial = driver.create(setup, people[0]?.displayName || people[0]?.username || "Observador");
      const result=row.only_bots?{state:initial,before:driver.project(initial),version:row.version+1,status:"playing" as const,frames:[]}:execute(driver,initial,row.version+1);
      row.state=result.state; row.version=result.version; row.status=result.status;
      await recordFrames(client,row.id,[{action:{type:"start"},state:result.before,version:result.frames[0]?.version ? result.frames[0].version-1 : row.version},...result.frames.map(frame=>({...frame,action:driver.eventAction(frame.action)}))]);
    }
    if(closedReason)row.status="abandoned";
    await client.query("update game_matches set owner_id=$2,version=$3,status=$4,state=$5,capacity=$6,options=$7,entry_amount=$8,bots=$9,lobby_closed_reason=$10,updated_at=clock_timestamp() where id=$1",[row.id,row.owner_id,row.version,row.status,row.state===null?null:JSON.stringify(row.state),row.capacity,JSON.stringify(row.options),row.entry_amount,row.bots,closedReason]);
    if(closedReason)await clearClosedLobby(client,row.id);
    if(!row.development && row.state!==null)await settleMatch(client,row.id,row.code,row.status,driver.outcome(row.state));
    const currentPeople=(await participants(client,[row.id])).get(row.id) ?? [];
    const response=row.status==="abandoned" ? {code:row.code,status:"closed"} : await roomView(client,row,currentPeople);
    await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",[row.id,actor,input.commandId,payloadHash,JSON.stringify(response)]);
    return response;
  }, true);
}

async function latestBoard(client: Client, roomId: string, lock = false) {
  return (await client.query<Row>(`select * from game_matches where continuous_room_id=$1
    order by created_at desc,id desc limit 1 ${lock ? "for update" : ""}`, [roomId])).rows[0];
}

async function currentSpyfallMatch(client: Client, row: Row, lock = false) {
  if (isSpyfallTable(row) && !row.continuous_room_id && row.status === "finished")
    return await latestBoard(client, row.id, lock) ?? row;
  return row;
}

// The first match keeps the lobby URL. Rematches use new archive rows and a
// monotonic revision so an old command cannot apply to a newly dealt table.
async function restartSpyfall(client: PoolClient, room: Row, actor: string, expectedVersion: number | undefined) {
  const current = await latestBoard(client, room.id, true) ?? room;
  if (actor !== current.owner_id) throw new MatchError("HOST_ONLY", 403, "Somente o host pode jogar novamente.");
  if (current.version !== expectedVersion || current.status !== "finished")
    throw new MatchError("VERSION_CONFLICT", 409, "A partida mudou. Sincronize para continuar.");
  const enabled = await client.query("select 1 from games where id=$1 and enabled and deleted_at is null for share", [room.game_id]);
  if (!enabled.rows.length) throw new MatchError("NOT_FOUND", 404, "Jogo indisponível.");
  const people = (await participants(client, [current.id])).get(current.id) ?? [];
  const active = await client.query<{ id: string }>("select id from users where id=any($1::uuid[]) and status='active'", [people.map(person => person.localControllerId ?? person.userId)]);
  const activeIds = new Set(active.rows.map(person => person.id));
  const roster = people.filter(person => activeIds.has(person.localControllerId ?? person.userId)).sort((left, right) => left.seat - right.seat);
  const definition = gameDefinitions[room.game_slug];
  if (roster.length < definition.minPlayers)
    throw new MatchError("NOT_ENOUGH_PLAYERS", 409, `A sala precisa de pelo menos ${definition.minPlayers} jogadores.`);
  const driver = resolveDriver(room);
  let setup: GameSetup = {
    options: room.options,
    setup: roster.map(person => ({ kind: "human", name: person.displayName || person.username })),
    previous: { state: current.state, seats: roster.map(person => person.seat) },
  };
  try { if (driver.prepareSetup) setup = await driver.prepareSetup(client, setup); }
  catch (error) {
    if (error instanceof SetupUnavailable) throw new MatchError(error.code, 409, error.message);
    throw error;
  }
  const state = driver.create(setup, "");
  const id = randomUUID();
  const code = randomBytes(6).toString("hex").toUpperCase();
  const version = current.version + 1;
  await client.query(`insert into game_matches(id,code,game_id,game_slug,owner_id,created_by,rules_version,version,status,state,capacity,options,
    creation_request_id,creation_hash,creation_response,development,continuous_room_id)
    values($1,$2,$3,$4,$5,$5,$6,$7,'playing',$8,$9,$10,$1,'continuous-board','{}',$11,$12)`,
  [id,code,room.game_id,room.game_slug,actor,room.rules_version,version,JSON.stringify(state),room.capacity,JSON.stringify(room.options),room.development,room.id]);
  await client.query(`insert into game_match_players(match_id,seat,user_id,controller_id,name,kind,local_session_hash)
    select $1,ordered.ordinality-1,p.user_id,p.controller_id,p.name,p.kind,p.local_session_hash
    from unnest($2::integer[]) with ordinality ordered(seat,ordinality)
    join game_match_players p on p.match_id=$3 and p.seat=ordered.seat`, [id,roster.map(person => person.seat),current.id]);
  await recordFrames(client, id, [{ action: { type: "start" }, state: driver.project(state), version }]);
  await client.query("update game_matches set started_at=clock_timestamp() where id=$1", [id]);
  await client.query("select pg_notify('croebet_matches',$1)", [JSON.stringify({kind:"room",code:room.code,directory:true,matches:true})]);
  return { code: room.code, status: "started" as const };
}

async function continuousLobbyAction(client: PoolClient, row: Row, driver: MatchDriver<GameView, GameEngineAction>,
  actor: string, kind: LobbyAction, input: LobbyInput) {
  await authorizeRoomAccess(client, row, actor);
  const people = (await participants(client, [row.id])).get(row.id) ?? [];
  const member = people.find(person => person.userId === actor);
  const board = await latestBoard(client, row.id, true);

  const options = codenamesOptionsSchema.parse(row.options);
  const { teamChoices = {}, masterChoices = [], masterSlots, ...boardOptions } = options;
  const previousView = board && board.status !== "playing" ? driver.project(driver.parse(board.state)) : null;
  const waitingSlots = masterSlots ?? (previousView && "masterSlots" in previousView ? previousView.masterSlots : 1);
  if (kind === "start" || kind === "close" || kind === "reset-board") {
    if (row.owner_id !== actor) throw new MatchError("HOST_ONLY", 403, "Somente o host pode iniciar, reiniciar ou encerrar a partida.");
    if (row.version !== input.expectedVersion) throw new MatchError("VERSION_CONFLICT", 409, "A sala mudou. Tente novamente.");
    if (kind === "reset-board") {
      if (!board || board.status !== "playing") return roomView(client, row, people);
      await client.query("update game_matches set status='abandoned',version=version+1,updated_at=clock_timestamp() where id=$1", [board.id]);
      row.version++;
      await client.query("update game_matches set version=$2,updated_at=clock_timestamp() where id=$1", [row.id, row.version]);
      return roomView(client, row, people);
    }
    if (kind === "close") {
      if (board?.status === "playing") await client.query("update game_matches set status='abandoned',version=version+1,updated_at=clock_timestamp() where id=$1", [board.id]);
      await client.query("update game_matches set status='abandoned',version=version+1,lobby_closed_reason='host-closed',updated_at=clock_timestamp() where id=$1", [row.id]);
      await clearClosedLobby(client, row.id);
      return { code: row.code, status: "closed" as const };
    }
    if (row.development) await requireGameTester(client, actor);
    if (!member) throw new MatchError("NOT_A_PARTICIPANT", 403, "Entre na sala para abrir um tabuleiro.");
    if (board?.status === "playing") throw new MatchError("BOARD_PLAYING", 409, "O tabuleiro atual ainda está em andamento.");
    const previousPeople = board ? (await participants(client, [board.id])).get(board.id) ?? [] : [];
    const previousSeats = new Map(previousPeople.map(person => [person.userId, person.seat]));
    let setup: GameSetup = {
      options: boardOptions,
      setup: people.map(person => ({ kind: "human", name: person.displayName || person.username })),
      content: {
        masterSlots: ("masterSlots" in input ? input.masterSlots : undefined) ?? waitingSlots,
        guessSeconds: "guessSeconds" in input ? input.guessSeconds : null,
        selectedMasters: people.map(person => masterChoices.includes(person.userId)),
        selectedTeams: people.map(person => teamChoices?.[person.userId]),
      },
      previous: board ? { state: board.state, seats: people.map(person => previousSeats.get(person.userId) ?? null) } : undefined,
    };
    try { if (driver.prepareSetup) setup = await driver.prepareSetup(client, setup); }
    catch (error) {
      if (error instanceof SetupUnavailable) throw new MatchError(error.code, 409, error.message);
      throw error;
    }
    row.options = { ...boardOptions, masterSlots: ("masterSlots" in input ? input.masterSlots : undefined) ?? waitingSlots };
    const boardId = randomUUID();
    const state = driver.create(setup, "");
    const boardCode = randomBytes(6).toString("hex").toUpperCase();
    await client.query(`insert into game_matches(id,code,game_id,game_slug,owner_id,created_by,rules_version,version,status,state,capacity,options,
      creation_request_id,creation_hash,creation_response,development,continuous_room_id,beta)
      values($1,$2,$3,$4,$5,$5,$6,1,'playing',$7,$8,$9,$1,'continuous-board','{}',$10,$11,$12)`,
    [boardId,boardCode,row.game_id,row.game_slug,actor,row.rules_version,JSON.stringify(state),row.capacity,JSON.stringify(boardOptions),row.development,row.id,row.beta]);
    for (const [seat, person] of people.entries()) {
      await client.query("insert into game_match_players(match_id,seat,user_id,controller_id,name,kind) values($1,$2,$3,$3,$4,'user')",
        [boardId,seat,person.userId,person.displayName || person.username]);
    }
    await recordFrames(client, boardId, [{ action: { type: "start" }, state: driver.project(state), version: 1 }]);
    // The shared archive initializes when the first public frame exists.
    await client.query("update game_matches set started_at=clock_timestamp() where id=$1", [boardId]);
  } else if (kind === "choose-master" || kind === "set-master-slots") {
    if (board?.status === "playing") throw new MatchError("BOARD_PLAYING", 409, "O tabuleiro atual já está em andamento.");
    if (kind === "set-master-slots") {
      if (row.owner_id !== actor) throw new MatchError("HOST_ONLY", 403, "Somente o host pode alterar o número de vagas.");
      if (row.version !== input.expectedVersion) throw new MatchError("VERSION_CONFLICT", 409, "A sala mudou. Tente novamente.");
    } else if (!member) {
      throw new MatchError("NOT_A_PARTICIPANT", 403, "Entre na sala para escolher seu papel.");
    }
    const previousPeople = board ? (await participants(client, [board.id])).get(board.id) ?? [] : [];
    const previousSeats = new Map(previousPeople.map(person => [person.userId, person.seat]));
    const teamFor = (userId: string) => {
      const seat = previousSeats.get(userId);
      return userId in teamChoices ? teamChoices[userId] :
        previousView && "masterSlots" in previousView && seat !== undefined ? previousView.players[seat]?.team ?? null : null;
    };
    const countMasters = (team: CodenamesTeam) => masterChoices.filter(userId => teamFor(userId) === team).length;
    if (kind === "set-master-slots") {
      const slots = "masterSlots" in input ? input.masterSlots : undefined;
      if (slots === undefined) throw new MatchError("INVALID_INPUT", 400, "Informe o número de vagas.");
      if (codenamesTeamSchema.options.some(team => countMasters(team) > slots))
        throw new MatchError("MASTER_SLOTS_OCCUPIED", 409, "O limite precisa acomodar os mestres-espiões já escolhidos.");
      row.options = { ...options, masterSlots: slots };
    } else {
      const team = teamFor(actor);
      const claim = "claim" in input && input.claim;
      if (!team && claim) throw new MatchError("TEAM_REQUIRED", 409, "Entre em uma equipe para assumir uma vaga de mestre-espião.");
      if (claim === masterChoices.includes(actor)) return roomView(client, row, people);
      if (claim && team && countMasters(team) >= waitingSlots)
        throw new MatchError("MASTER_SLOTS_OCCUPIED", 409, "Todas as vagas de mestre-espião dessa equipe estão ocupadas.");
      row.options = { ...options, masterChoices: claim ? [...masterChoices, actor] : masterChoices.filter(userId => userId !== actor) };
    }
  } else if (kind === "join" || kind === "leave" || kind === "choose-team") {
    const team = "team" in input ? input.team : undefined;
    if (kind === "choose-team" && team === undefined)
      throw new MatchError("INVALID_INPUT", 400, "Escolha uma equipe.");
    if (kind === "choose-team" && !member && team === null)
      throw new MatchError("NOT_A_PARTICIPANT", 403, "Entre na sala para escolher uma equipe.");
    const joining = !member && (kind === "join" || kind === "choose-team");
    if (joining) {
      if (people.length >= row.capacity) throw new MatchError("LOBBY_FULL", 409, "Esta sala está lotada.");
      const occupied = new Set(people.map(person => person.seat));
      const seat = Array.from({ length: row.capacity }, (_, index) => index).find(index => !occupied.has(index));
      await client.query(`insert into game_match_players(match_id,seat,user_id,controller_id,name,kind)
        select $1,$2,id,id,username,'user' from users where id=$3`, [row.id,seat,actor]);
    } else if (kind === "leave" && member) {
      if (actor in teamChoices || masterChoices.includes(actor)) {
        delete teamChoices[actor];
        row.options = { ...options, teamChoices, masterChoices: masterChoices.filter(userId => userId !== actor) };
      }
      await client.query("delete from game_match_players where match_id=$1 and user_id=$2", [row.id,actor]);
      await client.query("delete from match_presence where match_id=$1 and user_id=$2", [row.id,actor]);
    } else if (kind !== "choose-team") {
      return roomView(client, row, people);
    }
    if (board?.status === "playing" && driver.membership) {
      const found = await client.query<{ seat: number }>("select seat from game_match_players where match_id=$1 and user_id=$2", [board.id,actor]);
      const registered = found.rows[0];
      let seat = registered?.seat;
      let name: string | null = null;
      if (joining) {
        const { rows: [user] } = await client.query<{ name: string }>("select coalesce(nullif(display_name,''),username) name from users where id=$1", [actor]);
        name = user.name;
        if (registered) await client.query("update game_match_players set controller_id=$2 where match_id=$1 and user_id=$2", [board.id,actor]);
        else {
          const { rows: [next] } = await client.query<{ seat: number }>("select coalesce(max(seat)+1,0)::int seat from game_match_players where match_id=$1", [board.id]);
          seat = next.seat;
          await client.query("insert into game_match_players(match_id,seat,user_id,controller_id,name,kind) values($1,$2,$3,$3,$4,'user')", [board.id,seat,actor,name]);
        }
      } else if (kind === "leave") {
        await client.query("update game_match_players set controller_id=null where match_id=$1 and user_id=$2", [board.id,actor]);
      }
      if (seat !== undefined) {
        const previous = driver.parse(board.state);
        let state = kind === "leave" || joining ? driver.membership(previous, seat, name) : previous;
        if (kind === "choose-team" && team !== undefined) {
          const action = { game: "codenames", type: "word-team", team } as const;
          const view = driver.project(state);
          if ("masterSlots" in view && view.players[seat]?.team !== team && !driver.authorize?.(state, seat, action))
            throw new MatchError("MASTER_ROLE_LOCKED", 409, "Quem viu o mapa como mestre-espião só pode voltar a jogar na próxima rodada.");
          state = driver.apply(state, { type: "word-resolved", seat, action, at: Date.now() });
        }
        if (state !== previous) {
          await recordFrames(client, board.id, [{ action: { type: "step" }, state: driver.project(state), version: board.version + 1 }]);
          await client.query("update game_matches set state=$2,version=version+1,updated_at=clock_timestamp() where id=$1", [board.id,JSON.stringify(state)]);
        }
      }
    } else if (kind === "choose-team" && team !== undefined) {
      if (teamChoices[actor] === team) return roomView(client, row, people);
      row.options = { ...options, teamChoices: { ...teamChoices, [actor]: team }, masterChoices: masterChoices.filter(userId => userId !== actor) };
    }
  } else {
    throw new MatchError("ACTION_UNAVAILABLE", 409, "Esta ação não está disponível nesta sala.");
  }
  row.version++;
  await client.query("update game_matches set version=$2,options=$3,updated_at=clock_timestamp() where id=$1", [row.id, row.version, JSON.stringify(row.options)]);
  return roomView(client, row, (await participants(client, [row.id])).get(row.id) ?? []);
}

export async function clearClosedLobby(client: PoolClient, matchId: string) {
  await client.query("delete from game_match_invitations where match_id=$1",[matchId]);
  await client.query("delete from match_presence where match_id=$1",[matchId]);
}
export async function commandMatch(pool: Pool, actor: string, sessionHash: string, code: string, input: GameCommand | {commandId:string;expectedVersion:number}, abandon=false) {
  return matchTransaction(pool,actor,sessionHash,async client=>{
    const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]); let row=found.rows[0];
    if(!row) throw new MatchError("NOT_FOUND",404,"Partida não encontrada.");
    row = await currentSpyfallMatch(client, row, true);
    const move = "action" in input ? input.action : undefined;
    const hostAction = move?.type === "spyfall-control" || move?.type === "spyfall-transfer";
    const people=(await participants(client,[row.id])).get(row.id) ?? [];
    const requestedSeat = row.casual && "seat" in input ? input.seat : move && "seat" in move ? move.seat : undefined;
    const accountSeat = people.find(person => person.userId === actor);
    const localSeat = requestedSeat === undefined || (!row.casual && !isSpyfallTable(row)) ? undefined
      : people.find(person => person.seat === requestedSeat && person.localControllerId === actor);
    const member = row.casual && requestedSeat !== undefined && requestedSeat !== accountSeat?.seat ? localSeat : localSeat ?? accountSeat;
    if(!member) throw new MatchError("NOT_FOUND",404,"Partida não encontrada.");
    if (member.localControllerId && !(await client.query(
      "select 1 from game_match_players where match_id=$1 and seat=$2 and local_session_hash=$3",
      [row.id, member.seat, sessionHash])).rows.length)
      throw new MatchError("NOT_FOUND", 404, "Jogador indisponível neste aparelho.");
    const payloadHash=hash({actor,abandon,input});
    const receipt=await client.query("select payload_hash,response from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",[row.id,actor,input.commandId]);
    if(receipt.rows[0]) { if(receipt.rows[0].payload_hash!==payloadHash) throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Comando já utilizado."); return gameMatchResultSchema.parse(receipt.rows[0].response); }
    if (isSpyfallTable(row) && hostAction && actor !== row.owner_id)
      throw new MatchError("HOST_ONLY", 403, "Somente o host pode controlar a partida.");
    if (move?.type === "spyfall-control" && move.control === "cancel")
      throw new MatchError("ACTION_UNAVAILABLE", 409, "Abra os controles de saída da partida para cancelar.");
    const stale=row.version!==input.expectedVersion;
    const versionConflict=()=>new MatchError("VERSION_CONFLICT",409,"A partida mudou. Sincronize para continuar.");
    if(row.status!=="playing" || input.expectedVersion>row.version) throw versionConflict();
    const driver=resolveDriver(row);
    if(stale && !(
      driver.authorize && "action" in input && !abandon &&
      (driver.concurrentActions === true || driver.concurrentActions?.(input.action))
    )) throw versionConflict();
    await authorizeRoomAccess(client,row,actor);
    if (abandon && driver.membership) throw new MatchError("ACTION_UNAVAILABLE",409,"Saia pela sala para liberar seu papel.");
    const state=driver.parse(row.state);
    if(!driver.human(state,member.seat))throw new MatchError("PARTICIPATION_ENDED",403,"Um bot já controla sua vaga.");
    if(!abandon) {
      const enabled=await client.query("select 1 from games where id=$1 and enabled=true for share",[row.game_id]);
      if(!enabled.rows[0]) throw new MatchError("NOT_FOUND",404,"Jogo indisponível.");
      const decision=driver.decision(state)?.seat;
      const permitted=driver.authorize ? "action" in input && driver.authorize(state,member.seat,input.action) : member.seat===decision;
      if(!permitted && stale)throw versionConflict();
      if(!permitted)throw new MatchError("NOT_YOUR_TURN",403,driver.authorize?"Esta ação não está disponível para você agora.":"Aguarde sua vez.");
    }
    if (isSpyfallTable(row) && move?.type === "spyfall-transfer") {
      const target = people.find(person => person.seat === move.target && !person.localControllerId && person.userId !== actor);
      if (!target || !(await client.query("select 1 from users where id=$1 and status='active'", [target.userId])).rows.length)
        throw new MatchError("INVALID_TARGET", 409, "Escolha outro jogador com conta ativa.");
      row.owner_id = target.userId;
    }
    await checkCancellationDeadline(client,row);
    if (move?.type === "spyfall-reveal-spy" && !row.development && await readCancellation(client, row.id))
      throw new MatchError("ACTION_UNAVAILABLE", 409, "Aguarde a votação de abandono coletivo.");
    const action = "action" in input
      ? (driver.prepareCommand ? await driver.prepareCommand(client, row.id, state, member.seat, input.action) : input.action)
      : undefined;
    const result=abandon ? await replaceParticipant(client,row,people,member.seat) : execute(driver,state,row.version,action);
    if(!row.development)await settleMatch(client,row.id,row.code,result.status,driver.outcome(result.state));
    const frames=result.frames.filter(frame => !driver.transient?.(frame.action as GameEngineAction)).map(frame=>({...frame,action:frame.action.type==="replace" || frame.action.type==="start"?frame.action:driver.eventAction(frame.action)}));
    await recordFrames(client,row.id,frames);
    await client.query("update game_matches set state=$2,version=$3,status=$4,owner_id=$5,updated_at=clock_timestamp() where id=$1",[row.id,JSON.stringify(result.state),result.version,result.status,row.owner_id]);
    // The archive trigger records ended_at on update. Read the final projection
    // afterwards so the command receipt includes the same duration as a reload.
    const response=driver.snapshotOnly?{ok:true as const}:gameExecutionResultSchema.parse({match:await roomView(client,{...row,...result},people),before:result.before,frames});
    await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",[row.id,actor,input.commandId,payloadHash,JSON.stringify(response)]);
    return response;
  }, abandon);
}


const onlineAccounts = `from user_presence p join users u on u.id=p.user_id
  where p.expires_at>clock_timestamp() and u.status='active'`;

export async function readOnlineCount(client: Client) {
  const result = await client.query<{ count: number }>(`select count(*)::int as count ${onlineAccounts}`);
  return result.rows[0]?.count ?? 0;
}

export async function readOnlineUsers(client: Client) {
  const { rows } = await client.query<{ username: string; display_name: string; avatar_key: string | null; hat_image_id?: string | null }>(
    `select u.username,u.display_name,u.avatar_key,${equippedHatImage} as hat_image_id ${onlineAccounts} order by lower(u.username),u.id`,
  );
  return onlineUsersSchema.parse(rows.map(user => ({
    username: user.username, displayName: user.display_name, avatarUrl: avatarUrl(user.avatar_key), ...equippedHat(user.hat_image_id),
  })));
}

/** A visible authenticated page renews a lease; an open login session alone is not online. */
export async function refreshPresence(pool: Pool, actor: string, sessionHash: string) {
  return matchTransaction(pool, actor, sessionHash, async client => {
    await client.query(`insert into user_presence(user_id,expires_at) values($1,clock_timestamp()+interval '75 seconds')
      on conflict(user_id) do update set expires_at=excluded.expires_at`, [actor]);
    const invitations = await readLobbyInvitations(client, actor);
    const emblems = [...await recordEmblemPresence(client, actor), ...await reconcileOnlineAchievements(client, actor)];
    return presenceSnapshotSchema.parse({ ...invitations, onlineCount: await readOnlineCount(client), ...(emblems.length ? { emblems } : {}) });
  });
}
export async function readLobbyInvitations(client: Client, actor: string) {
  const result=await client.query<{code:string;game:string;game_name:string;development:boolean;username:string;display_name:string;avatar_key:string|null;hat_image_id?:string|null;expires_at:Date}>(`
    select m.code,m.game_slug as game,g.name as game_name,m.development,u.username,u.display_name,u.avatar_key,${equippedHatImage} as hat_image_id,i.expires_at from game_match_invitations i
    join game_matches m on m.id=i.match_id join games g on g.id=m.game_id join users u on u.id=i.sender_id
    where i.recipient_id=$1 and i.expires_at>clock_timestamp() and m.status='lobby' and g.enabled and u.status='active'
    and not exists(select 1 from game_match_players p where p.match_id=m.id and p.user_id=$1)
    and (not m.development or m.game_slug<>'hexisland' or $2)
    order by i.expires_at desc,i.id limit 50`,[actor,await isGameTester(client,actor)]);
  return lobbyInvitationsSchema.parse({items:result.rows.map(row=>({code:row.code,game:row.game,gameName:row.game_name,development:row.development,username:row.username,displayName:row.display_name,avatarUrl:avatarUrl(row.avatar_key), ...equippedHat(row.hat_image_id), expiresAt:row.expires_at.toISOString()}))});
}

export async function listLobbyPlayers(pool: Pool, actor: string, code: string, q: string) {
  return read(pool, async client => {
    const room=await client.query<Pick<Row,"id"|"game_slug"|"development">>("select m.id,m.game_slug,m.development from game_matches m join games g on g.id=m.game_id where m.code=$1 and m.owner_id=$2 and m.status='lobby' and g.enabled",[code,actor]);
    if(!room.rows[0])throw new MatchError("HOST_ONLY",403,"Somente o host pode convidar para uma sala aberta.");
    const rows=await client.query<{id:string;username:string;display_name:string;avatar_key:string|null;hat_image_id?:string|null;online:boolean;invited:boolean}>(`
      select u.id,u.username,u.display_name,u.avatar_key,${equippedHatImage} as hat_image_id,coalesce(p.expires_at>clock_timestamp(),false) as online,
        exists(select 1 from game_match_invitations i where i.match_id=$1 and i.recipient_id=u.id and i.expires_at>clock_timestamp()) as invited
      from users u left join user_presence p on p.user_id=u.id
      where u.status='active' and u.id<>$2 and (not $4 or u.role=any($5::text[]))
      and (strpos(lower(u.username),lower($3))>0 or strpos(lower(u.display_name),lower($3))>0)
      and not exists(select 1 from game_match_players member where member.match_id=$1 and member.user_id=u.id)
      order by online desc,lower(u.username),u.id limit 101`,
      [room.rows[0].id,actor,q,room.rows[0].development && room.rows[0].game_slug === "hexisland",gameTestRoles]);
    return lobbyPlayersSchema.parse({
      items: rows.rows.slice(0,100).map(row => ({
        userId: row.id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: avatarUrl(row.avatar_key), ...equippedHat(row.hat_image_id),
        online: row.online,
        invited: row.invited,
      })),
      hasMore: rows.rows.length > 100,
    });
  });
}
export async function inviteLobbyPlayer(pool: Pool, actor: string, sessionHash: string, code: string, target: string) {
  return matchTransaction(pool, actor, sessionHash, async client => {
    const result=await client.query<Pick<Row,"id"|"owner_id"|"status"|"capacity"|"game_slug"|"development"|"bots"|"only_bots"> & {enabled:boolean}>("select m.id,m.owner_id,m.status,m.capacity,m.game_slug,m.development,m.bots,m.only_bots,g.enabled from game_matches m join games g on g.id=m.game_id where m.code=$1 for update of m",[code]);
    const room=result.rows[0];
    if(!room || room.status!=="lobby" || !room.enabled)throw new MatchError("LOBBY_CLOSED",409,"Esta sala não está aberta.");
    if(room.owner_id!==actor)throw new MatchError("HOST_ONLY",403,"Somente o host pode convidar.");
    if(room.development)await requireGameTester(client,actor);
    if(room.development && room.game_slug === "hexisland")await requireGameTester(client,target);
    if(room.only_bots)throw new MatchError("TEST_BOTS_ONLY",409,"Esta partida é apenas de bots.");
    const members=await client.query("select user_id from game_match_players where match_id=$1",[room.id]);
    const reserved=await reservations(client,room.id);
    if(reserved.some(p=>p.userId===target))return {ok:true as const};
    const occupied=members.rows.length+(room.bots ?? 0)+reserved.length;
    if(occupied>=room.capacity)throw new MatchError("LOBBY_FULL",409,"Esta sala está lotada.");
    if(target===actor || members.rows.some(p=>p.user_id===target))throw new MatchError("ALREADY_JOINED",409,"Esta pessoa já está na sala.");
    const recipient=await client.query("select 1 from users where id=$1 and status='active'",[target]);
    if(!recipient.rows.length)throw new MatchError("NOT_FOUND",404,"Usuário indisponível.");
    await checkLobbyCapacity(client,room.game_slug,occupied+1);
    await client.query(`insert into game_match_invitations(match_id,sender_id,recipient_id,expires_at) values($1,$2,$3,clock_timestamp()+($4 * interval '1 millisecond'))
      on conflict(match_id,recipient_id) do update set sender_id=excluded.sender_id,expires_at=excluded.expires_at
      where game_match_invitations.expires_at<=clock_timestamp()`,[room.id,actor,target,lobbyInvitationDurationMs]);
    await client.query("update game_matches set version=version+1 where id=$1",[room.id]);
    return {ok:true as const};
  }, true);
}

export async function declineInvitation(pool: Pool, actor: string, sessionHash: string, code: string) {
  return matchTransaction(pool,actor,sessionHash,async client=>{
    const room=await client.query("select id from game_matches where code=$1 and status='lobby' for update",[code]);
    if(room.rows[0]){
      const removed=await client.query("delete from game_match_invitations where match_id=$1 and recipient_id=$2 returning id",[room.rows[0].id,actor]);
      if(removed.rowCount)await client.query("update game_matches set version=version+1 where id=$1",[room.rows[0].id]);
    }
    return {ok:true as const};
  }, true);
}

async function isGameTester(client:Client,actor:string){
 const user=await client.query("select 1 from users where id=$1 and role=any($2::text[]) and status='active'",[actor,gameTestRoles]);
 return user.rows.length>0;
}
async function requireGameTester(client:Client,actor:string){
 if(!await isGameTester(client,actor))throw new MatchError("GAME_TEST_FORBIDDEN",403,"Esta ação exige permissão para testar jogos.");
}
async function authorizeRoomAccess(client:Client,row:RoomAccess,actor:string|null){
 const continuous = getGameDefinition(row.game_slug)?.continuous;
 if(!row.development && !(row.beta && continuous))return;
 if(!actor && (row.development || row.continuous_room_id))throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
 const tester = row.development && actor && await isGameTester(client,actor);
 if(row.development && row.game_slug === "hexisland" && !tester)throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
 if (continuous) {
   const open = await client.query(`select 1 from game_matches room join games g on g.id=room.game_id
     where room.id=$1 and room.status='lobby' and g.enabled and g.deleted_at is null`, [row.continuous_room_id ?? row.id]);
   // A direct board URL follows the same membership and closed-room checks as the room sync.
   if (open.rows.length && (!row.continuous_room_id || row.status !== "playing" ||
     (await client.query("select 1 from game_match_players where match_id=$1 and user_id=$2", [row.continuous_room_id, actor])).rows.length)) return;
   throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
 }
 if(tester && (row.status==="lobby" || row.status==="playing"))return;
 const allowed=await client.query(`select 1 where $1::uuid=$2::uuid or exists(select 1 from game_match_players where match_id=$3 and user_id=$1) or exists(select 1 from game_match_invitations where match_id=$3 and recipient_id=$1 and expires_at>clock_timestamp())`,[actor,row.owner_id,row.id]);
 if(!allowed.rows.length)throw new MatchError("NOT_FOUND",404,"Sala não encontrada.");
}
export async function stepTest(pool:Pool,actor:string,sessionHash:string,code:string,input:{commandId:string;expectedVersion:number}){
 return matchTransaction(pool,actor,sessionHash,async client=>{
 await requireGameTester(client,actor);
 const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]);const row=found.rows[0];
 if(!row || !row.development || !row.only_bots || row.owner_id!==actor)throw new MatchError("NOT_FOUND",404,"Teste não encontrado.");
 const digest=hash({kind:"test-step",input});const receipt=await client.query("select payload_hash from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",[row.id,actor,input.commandId]);
 if(receipt.rows[0]){if(receipt.rows[0].payload_hash!==digest)throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Comando já usado.");return {ok:true as const};}
 if(row.status!=="playing" || row.version!==input.expectedVersion)throw new MatchError("VERSION_CONFLICT",409,"A partida mudou.");
 const driver=resolveDriver(row),current=driver.parse(row.state),action=driver.automatic(current);
 if(!action)throw new MatchError("NO_AUTOMATION",409,"Não há jogada automática.");
 const state=driver.apply(current,action),finished=driver.finished(state);
 driver.parse(state);
 await recordFrames(client,row.id,[{action:driver.eventAction(action),state:driver.project(state),version:row.version+1}]);
 await client.query("update game_matches set state=$2,status=$3,version=version+1,updated_at=clock_timestamp() where id=$1",[row.id,JSON.stringify(state),finished?"finished":"playing"]);
 await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",[row.id,actor,input.commandId,digest,JSON.stringify({ok:true})]);
 return {ok:true as const};
 });
}

export async function endTest(pool:Pool,actor:string,sessionHash:string,code:string,input:{commandId:string;expectedVersion:number}){
 return matchTransaction(pool,actor,sessionHash,async client=>{
 await requireGameTester(client,actor);
 const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]);
 const root=found.rows[0];
 if(!root)throw new MatchError("NOT_FOUND",404,"Teste não encontrado.");
 const row=await currentSpyfallMatch(client,root,true);
 if(!row.development || row.owner_id!==actor)throw new MatchError("NOT_FOUND",404,"Teste não encontrado.");
 if (getGameDefinition(row.game_slug)?.continuous && !row.continuous_room_id)
   throw new MatchError("ACTION_UNAVAILABLE", 409, "Use Encerrar sala para fechar a sala e o tabuleiro.");
 if(row.status==="abandoned")return {ok:true as const};
 if(row.status==="finished")throw new MatchError("MATCH_FINISHED",409,"A partida já terminou.");
 // Spyfall reuses the public URL for rematches. Require its current revision so an older
 // cancellation cannot end a new deal; other tests accept revisions from before a move.
 if(input.expectedVersion>row.version || (isSpyfallTable(row) && input.expectedVersion!==row.version))throw new MatchError("VERSION_CONFLICT",409,"A partida mudou.");
 requireNoSpyfallGuess(row);
 await client.query("update game_matches set status='abandoned',lobby_closed_reason=case when status='lobby' then 'host-closed' else lobby_closed_reason end,version=version+1,updated_at=clock_timestamp() where id=$1",[row.id]);
 if(row.status==="lobby")await clearClosedLobby(client,row.id);
 return {ok:true as const};
 },true);
}

async function readCancellation(client: Client, matchId: string) {
  return (await cancellationsByMatch(client, [matchId])).get(matchId) ?? null;
}

async function checkCancellationDeadline(client: PoolClient, row: Row) {
  if (!row.development && row.status === "playing" && await hasExpiredCancellation(client, row.id)) {
    throw new MatchError("PROPOSAL_EXPIRED", 409, "O prazo da votação acabou. Aguarde a apuração.");
  }
}
export async function collectiveCancellation(pool:Pool,actor:string,sessionHash:string,code:string,input:{commandId:string;expectedVersion:number;proposalId?:string;accept?:boolean}){
 return matchTransaction(pool,actor,sessionHash,async client=>{
 const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]),root=found.rows[0];
 if(!root)throw new MatchError("NOT_FOUND",404,"Partida não encontrada.");
 const row=await currentSpyfallMatch(client,root,true);
 if(row.development)throw new MatchError("DEVELOPMENT_CANCELLATION",409,"Partidas de desenvolvimento usam cancelamento direto pelo administrador da sala.");
 const digest=hash({kind:"collective-cancellation",input});
 const receipt=await client.query("select payload_hash,response from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",[row.id,actor,input.commandId]);
 if(receipt.rows[0]){if(receipt.rows[0].payload_hash!==digest)throw new MatchError("IDEMPOTENCY_CONFLICT",409,"Comando já utilizado.");return {ok:true as const};}
 if(row.status!=="playing" || (!input.proposalId && row.version!==input.expectedVersion) || input.expectedVersion>row.version)throw new MatchError("VERSION_CONFLICT",409,"A partida mudou. Tente novamente.");
 requireNoSpyfallGuess(row);
 const controlled=await client.query<{controller_id:string}>("select controller_id from game_match_players where match_id=$1 and controller_id is not null order by seat",[row.id]);
 const eligible=[...new Set(controlled.rows.map(p=>p.controller_id))];
 if(!eligible.includes(actor))throw new MatchError("NOT_A_PARTICIPANT",403,"Somente jogadores na partida podem propor ou votar.");
 let proposalId: string;
 let acceptedCount: number;
 const pending=await readCancellation(client,row.id);
 await checkCancellationDeadline(client,row);
 if(!input.proposalId){
  if(pending)throw new MatchError("PROPOSAL_EXISTS",409,"Já existe uma proposta em votação.");
  proposalId=randomUUID();
  acceptedCount=1;
  await client.query("insert into game_match_cancellations(id,match_id,code,proposed_by,eligible_user_ids,accepted_user_ids,created_at) values($1,$2,$3,$4,$5,$6,clock_timestamp())",[proposalId,row.id,row.code,actor,JSON.stringify(eligible),JSON.stringify([actor])]);
 }else{
  if(!pending || pending.id!==input.proposalId)throw new MatchError("PROPOSAL_CLOSED",409,"Esta proposta não está mais em votação.");
  if(!pending.eligibleUserIds.includes(actor))throw new MatchError("NOT_ELIGIBLE",403,"Você não participa desta votação.");
  proposalId=pending.id;
  if(input.accept && !pending.acceptedUserIds.includes(actor)){
    pending.acceptedUserIds.push(actor);
    await client.query("update game_match_cancellations set accepted_user_ids=$2 where id=$1",[proposalId,JSON.stringify(pending.acceptedUserIds)]);
  }
  acceptedCount=pending.acceptedUserIds.length;
 }
 if(input.proposalId && input.accept===false) await resolveCancellation(client,row,proposalId,"rejected");
 else if(cancellationApproved(acceptedCount,pending?.eligibleUserIds.length ?? eligible.length,false)) await resolveCancellation(client,row,proposalId,"accepted");
 else await client.query("update game_matches set version=version+1,updated_at=clock_timestamp() where id=$1",[row.id]);
 await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",[row.id,actor,input.commandId,digest,JSON.stringify({ok:true})]);
 return {ok:true as const};
 },true);
}
// Compatibility aliases for clients already open during deployment.
export const commandLove = (pool:Pool,actor:string,session:string,code:string,input:GameCommand)=>commandMatch(pool,actor,session,code,input).then(()=>({ok:true as const}));
export const abandonLove = (pool:Pool,actor:string,session:string,code:string,input:{commandId:string;expectedVersion:number})=>commandMatch(pool,actor,session,code,input,true).then(()=>({ok:true as const}));

/** A short server lease prevents a closed tab from accumulating playback time forever. */
export async function trackTestPlayback(pool:Pool,actor:string,sessionHash:string,code:string,running:boolean) {
 return matchTransaction(pool,actor,sessionHash,async client=>{
  await requireGameTester(client,actor);
  const found=await client.query<Row>("select * from game_matches where code=$1 for update",[code]);
  const row=found.rows[0];
  if(!row || !row.development || !row.only_bots || row.owner_id!==actor)throw new MatchError("NOT_FOUND",404,"Teste não encontrado.");
  if(row.status!=="playing")return {ok:true as const};
  await client.query(`update game_matches set
    playback_milliseconds=playback_milliseconds+case when playback_since is null then 0 else greatest(0,floor(extract(epoch from (least(clock_timestamp(),playback_until)-playback_since))*1000))::bigint end,
    playback_since=case when $2 then clock_timestamp() end,
    playback_until=case when $2 then clock_timestamp()+interval '15 seconds' end where id=$1`,[row.id,running]);
  return {ok:true as const};
 });
}

/** One persisted automatic step per interval, with a row lock shared by human commands.
 * Only-bot development playback remains controlled by test-step. */
export async function advanceDeferredMatches(pool:Pool){
 for(const game of Object.keys(gameDefinitions) as GameId[]){
  for(const driver of gameDriverVersions(game)){
   const delay=driver.deferredAutomaticMs,timed=driver.timedAutomatic;if(!delay && !timed)continue;
   const minimumMs=typeof delay==="number"?delay:delay?.minimumMs ?? timed!.minimumMs;
   const client=await pool.connect();
   try{
    await client.query("begin");
    const rooms=await client.query<Row & { elapsed_ms:number }>(`select *, (extract(epoch from (statement_timestamp()-updated_at))*1000)::double precision as elapsed_ms
      from game_matches where game_slug=$1 and rules_version=$2 and status='playing' and not only_bots
      and updated_at<=statement_timestamp()-($3 * interval '1 millisecond') order by updated_at for update skip locked`,[game,driver.rulesVersion,minimumMs]);
    for(const row of rooms.rows){
     const current=driver.parse(row.state);
     if(delay && typeof delay!=="number" && row.elapsed_ms<delay.forState(current))continue;
     const timedAction=timed?.action(current,row.elapsed_ms);
     const action=timedAction ?? (delay?driver.automatic(current):null);if(!action)continue;
     if(timedAction && !delay){
      const result=execute(driver,current,row.version,action);
      if(!row.development)await settleMatch(client,row.id,row.code,result.status,driver.outcome(result.state));
      await recordFrames(client,row.id,result.frames.map(frame=>({...frame,action:driver.eventAction(frame.action)})));
      await client.query("update game_matches set state=$2,status=$3,version=$4,updated_at=clock_timestamp() where id=$1",[row.id,JSON.stringify(result.state),result.status,result.version]);
      continue;
     }
     const state=driver.apply(current,action);driver.parse(state);const status=driver.finished(state)?"finished":"playing";
     if(!row.development)await settleMatch(client,row.id,row.code,status,driver.outcome(state));
     await recordFrames(client,row.id,[{action:driver.eventAction(action),state:driver.project(state),version:row.version+1}]);
     await client.query("update game_matches set state=$2,status=$3,version=version+1,updated_at=clock_timestamp() where id=$1",[row.id,JSON.stringify(state),status]);
    }
    await client.query("commit");
   }catch(error){await client.query("rollback");throw error;}finally{client.release();}
  }
 }
}

export async function changeCasualSeat(pool: Pool, actor: string, sessionHash: string, code: string, input: CasualSeatCommand) {
  return matchTransaction(pool, actor, sessionHash, async client => {
    const { rows: [row] } = await client.query<Row>("select * from game_matches where code=$1 for update", [code]);
    const casual = row && getGameDefinition(row.game_slug)?.casual;
    if (!row?.casual || !casual) throw new MatchError("CASUAL_ONLY", 404, "Esta sala não oferece vagas casuais.");
    if (row.owner_id !== actor) throw new MatchError("HOST_ONLY", 403, "Somente o host pode editar as vagas.");
    const digest = hash({ kind: "casual-seat", input });
    const receipt = await client.query("select payload_hash,response from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3",
      [row.id, actor, input.commandId]);
    if (receipt.rows[0]) {
      if (receipt.rows[0].payload_hash !== digest) throw new MatchError("IDEMPOTENCY_CONFLICT", 409, "Comando já utilizado.");
      return lobbySchema.parse(readLobbyReceipt(receipt.rows[0].response));
    }
    if (row.status !== "lobby" || row.lobby_expires_at.getTime() <= Date.now())
      throw new MatchError("LOBBY_CLOSED", 409, "Esta sala não está mais aberta.");
    if (input.expectedVersion !== row.version)
      throw new MatchError("VERSION_CONFLICT", 409, "A sala mudou. Confira as vagas e tente novamente.");
    const change = input.change;
    const people = (await participants(client, [row.id])).get(row.id) ?? [];
    const target = change.type === "add" ? undefined : people.find(person => person.userId === change.participantId);
    if (change.type !== "add" && !(target?.bot || target?.localControllerId))
      throw new MatchError("INVALID_TARGET", 409, "Escolha um bot ou jogador local.");
    if (change.type === "remove") {
      await client.query("delete from game_match_players where match_id=$1 and id=$2", [row.id, change.participantId]);
    } else {
      const { settings } = change;
      const difficulty = settings.kind === "bot" ? settings.difficulty : undefined;
      if (difficulty && !casual.botDifficulty)
        throw new MatchError("INVALID_INPUT", 400, "Este jogo usa um único nível de bot.");
      if (people.some(person => person.userId !== target?.userId && person.displayName.toLocaleLowerCase() === settings.name.toLocaleLowerCase()))
        throw new MatchError("INVALID_INPUT", 400, "Use um nome diferente dos demais jogadores.");
      const level = settings.kind === "bot" && casual.botDifficulty ? difficulty ?? "medium" : null;
      if (change.type === "edit") {
        if (settings.kind !== (target?.bot ? "bot" : "guest"))
          throw new MatchError("INVALID_INPUT", 400, "O tipo da vaga não pode mudar.");
        await client.query("update game_match_players set name=$3,bot_difficulty=$4 where match_id=$1 and id=$2",
          [row.id, change.participantId, settings.name, level]);
      } else {
        if (people.length + (await reservations(client, row.id)).length >= row.capacity)
          throw new MatchError("LOBBY_FULL", 409, "Não há vagas na sala.");
        const seat = Array.from({ length: row.capacity }, (_, index) => index).find(index => !people.some(person => person.seat === index));
        await client.query("insert into game_match_players(match_id,seat,controller_id,name,kind,local_session_hash,bot_difficulty) values($1,$2,$3,$4,$5,$6,$7)",
          [row.id, seat, settings.kind === "guest" ? actor : null, settings.name, settings.kind, settings.kind === "guest" ? sessionHash : null, level]);
      }
    }
    row.version++;
    await client.query("update game_matches set version=$2,updated_at=clock_timestamp() where id=$1", [row.id, row.version]);
    const response = lobbySchema.parse(await roomView(client, row, (await participants(client, [row.id])).get(row.id) ?? []));
    await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)",
      [row.id, actor, input.commandId, digest, JSON.stringify(response)]);
    return response;
  });
}

export async function addLocalSpyfallPlayer(pool: Pool, actor: string, sessionHash: string, code: string, input: { commandId: string; name: string }) {
  return matchTransaction(pool, actor, sessionHash, async client => {
    const { rows: [row] } = await client.query<Row>("select * from game_matches where code=$1 for update", [code]);
    if (!row || !isSpyfallTable(row)) throw new MatchError("NOT_FOUND", 404, "Sala indisponível.");
    await authorizeRoomAccess(client, row, actor);
    const people = (await participants(client, [row.id])).get(row.id) ?? [];
    if (!people.some(person => person.userId === actor)) throw new MatchError("NOT_FOUND", 404, "Entre na sala para adicionar jogadores.");
    const digest = hash(input);
    const receipt = await client.query("select payload_hash from game_match_commands where match_id=$1 and actor_id=$2 and command_id=$3", [row.id, actor, input.commandId]);
    if (receipt.rows[0]) {
      if (receipt.rows[0].payload_hash !== digest) throw new MatchError("IDEMPOTENCY_CONFLICT", 409, "Comando já utilizado.");
      return { ok: true as const };
    }
    if (row.status !== "lobby") throw new MatchError("LOBBY_CLOSED", 409, "Adicione jogadores antes de iniciar.");
    if (people.length + (await reservations(client, row.id)).length >= row.capacity)
      throw new MatchError("LOBBY_FULL", 409, "Não há vagas na sala.");
    if (people.some(person => person.displayName.toLocaleLowerCase() === input.name.toLocaleLowerCase()))
      throw new MatchError("INVALID_INPUT", 400, "Use um nome diferente.");
    const seat = Array.from({ length: row.capacity }, (_, index) => index).find(index => !people.some(person => person.seat === index));
    await client.query("insert into game_match_players(match_id,seat,controller_id,name,kind,local_session_hash) values($1,$2,$3,$4,'guest',$5)", [row.id, seat, actor, input.name, sessionHash]);
    await client.query("update game_matches set version=version+1,updated_at=clock_timestamp() where id=$1", [row.id]);
    await client.query("insert into game_match_commands(match_id,actor_id,command_id,payload_hash,response) values($1,$2,$3,$4,$5)", [row.id, actor, input.commandId, digest, '{"ok":true}']);
    return { ok: true as const };
  });
}

export async function readSpyfallCard(pool: Pool, actor: string, sessionHash: string, code: string, input: { matchId: string; seat: number }) {
  return matchTransaction(pool, actor, sessionHash, async client => {
    const { rows: [root] } = await client.query<Row>("select * from game_matches where code=$1 for share", [code]);
    if (!root || !isSpyfallTable(root)) throw new MatchError("NOT_FOUND", 404, "Partida indisponível.");
    await authorizeRoomAccess(client, root, actor);
    const row = await currentSpyfallMatch(client, root);
    if (row.id !== input.matchId || row.status !== "playing") throw new MatchError("VERSION_CONFLICT", 409, "A partida mudou.");
    const controlled = await client.query("select 1 from game_match_players where match_id=$1 and controller_id=$2 and seat=$3 and (user_id=$2 or local_session_hash=$4)", [row.id, actor, input.seat, sessionHash]);
    if (!controlled.rows.length) throw new MatchError("NOT_FOUND", 404, "Carta indisponível.");
    const view = resolveDriver(row).projectFor(row.state, input.seat);
    if (!("clock" in view)) throw Error("Spyfall projection expected");
    return spyfallLocalCardSchema.parse({ identity: view.identity, voted: view.voted });
  });
}
