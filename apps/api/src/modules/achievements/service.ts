import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { achievementDefinitionSchema, achievementDefinitionsSchema, achievementsSchema, type AchievementWrite, type AchievementDefinition } from "@croebet/shared";
import { lucideIconNodes } from "@croebet/shared/lucide-icon-nodes";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";
import { validateMediaReferences } from "../media/service.ts";
import { achievementMetricsQuery, readAchievementMetrics } from "./metrics.ts";

const selection = `select d.*, coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'target',l.target,'description',l.description,'color',l.color,'imageUrl',l.image_url,'icon',l.icon,
  'locked',exists(select 1 from achievement_unlocks u where u.level_id=l.id)) order by l.target,l.id)
  from achievement_levels l where l.achievement_id=d.id and l.retired_at is null),'[]'::jsonb) as levels from achievement_definitions d`;
const project = (row: Record<string, unknown>) => achievementDefinitionSchema.parse({
  ...row, order: row.sort_order, gameId: row.game_id, imageUrl: row.image_url,
  archivedAt: (row.archived_at as Date | null)?.toISOString() ?? null, hasGrants: row.has_grants,
});
export async function readAchievementDefinitions(client: Pick<Pool | PoolClient, "query">) {
  const result = await client.query(`${selection} order by d.sort_order,d.id`);
  return achievementDefinitionsSchema.parse({ items: result.rows.map(project) });
}
export async function readAchievementDefinition(client: Pool, id: string) {
  const result = await client.query(`${selection} where d.id=$1`, [id]);
  if (!result.rows[0]) throw new ManagementError(404, "NOT_FOUND", "Conquista não encontrada.");
  return project(result.rows[0]);
}
export async function saveAchievement(pool: Pool, actorId: string, hash: string, id: string | null, input: AchievementWrite) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    // Catalog writes and reconciliations use the same lock, so an award cannot race a goal edit.
    await client.query("select pg_advisory_xact_lock(47851235)");
    let before: AchievementDefinition | undefined;
    if (id) {
      const row = (await client.query(`${selection} where d.id=$1 for update of d`, [id])).rows[0];
      if (!row) throw new ManagementError(404, "NOT_FOUND", "Conquista não encontrada.");
      before = project(row);
      if (before.version !== input.version) throw new ManagementError(409, "VERSION_CONFLICT", "A conquista foi alterada. Recarregue antes de salvar.");
      if (before.archivedAt) throw new ManagementError(409, "ACHIEVEMENT_ARCHIVED", "Esta conquista está arquivada.");
    } else if (input.version !== 0) throw new ManagementError(409, "VERSION_CONFLICT", "Recarregue antes de criar a conquista.");
    if (input.gameId && !(await client.query("select 1 from games where id=$1 and (deleted_at is null or id=$2)", [input.gameId, before?.gameId ?? null])).rows.length) {
      throw new ManagementError(404, "GAME_NOT_FOUND", "Jogo não encontrado.");
    }
    await validateMediaReferences(client, [input.imageUrl, ...input.levels.map(level=>level.imageUrl)]);
    const row = id ? (await client.query("update achievement_definitions set name=$2,icon=$3,metric=$4,active=$5,sort_order=$6,image_url=$7,color=$8,game_id=$9,version=version+1 where id=$1 returning id", [id,input.name,input.icon,input.metric,input.active,input.order,input.imageUrl ?? "",input.color ?? null,input.gameId ?? null])).rows[0]
      : (await client.query("insert into achievement_definitions(name,icon,metric,active,sort_order,image_url,color,game_id) values($1,$2,$3,$4,$5,$6,$7,$8) returning id", [input.name,input.icon,input.metric,input.active,input.order,input.imageUrl ?? "",input.color ?? null,input.gameId ?? null])).rows[0];
    const definitionId: string = row.id;
    const existing = await client.query(
      "select id from achievement_levels where id=any($1::uuid[]) and (achievement_id<>$2 or retired_at is not null)",
      [input.levels.map(level => level.id), definitionId]);
    if (existing.rows.length) throw new ManagementError(409, "LEVEL_CONFLICT", "Um dos níveis não está disponível para edição.");
    const previous = new Map(before?.levels.map(level => [level.id, level]));
    const next = new Map(input.levels.map(level => [level.id, level]));
    const scopeChanged = Boolean(before && (before.metric !== input.metric || before.gameId !== (input.gameId ?? null)));
    const revised = [...previous.values()].filter(level => scopeChanged || next.get(level.id)?.target !== level.target);
    const retired = new Set(revised.filter(level => level.locked).map(level => level.id));
    if (retired.size) await client.query(
      "update achievement_levels set retired_at=clock_timestamp() where id=any($1::uuid[])", [[...retired]]);
    // Release unique targets before reinserting edited levels. Referenced versions stay in the history.
    if (revised.length > retired.size) await client.query("delete from achievement_levels where id=any($1::uuid[])",
      [revised.filter(level => !retired.has(level.id)).map(level => level.id)]);
    const levels = input.levels.map(level => ({
      ...level, id: retired.has(level.id) ? randomUUID() : level.id,
      icon: level.icon === undefined ? previous.get(level.id)?.icon ?? null : level.icon,
      previousId: retired.has(level.id) ? level.id : null,
    }));
    await client.query(`insert into achievement_levels(id,achievement_id,target,description,color,image_url,icon)
      select x.id,$1,x.target,x.description,x.color,coalesce(x."imageUrl",''),x.icon
      from jsonb_to_recordset($2::jsonb) as x(id uuid,target bigint,description text,color text,"imageUrl" text,icon text)
      on conflict(id) do update set description=excluded.description,color=excluded.color,image_url=excluded.image_url,icon=excluded.icon`,
      [definitionId, JSON.stringify(levels)]);
    if (before && (scopeChanged || revised.some(level => next.has(level.id)))) {
      const currentIds = new Set(revised.map(level => level.id));
      await reevaluateRecipients(client, definitionId, input, levels.filter(level =>
        level.previousId || currentIds.has(level.id) || !previous.has(level.id)));
    }
    const after = project((await client.query(`${selection} where d.id=$1`, [definitionId])).rows[0]);
    await audit(client, actorId, definitionId, id ? "achievement.updated" : "achievement.created", "", { before, after });
    return after;
  });
}

async function reevaluateRecipients(client: PoolClient, id: string, input: AchievementWrite, levels: { id: string; target: number; previousId: string | null }[]) {
  if (!levels.length) return;
  // Refresh existing recipients in the edit transaction so their public profiles reflect the new rule immediately.
  await client.query(`with recipients as (
    select distinct u.user_id from achievement_unlocks u join achievement_levels l on l.id=u.level_id
    where l.achievement_id=$1 and not exists (
      select 1 from achievement_revocations r where r.achievement_id=$1 and r.user_id=u.user_id)
  ), progress as materialized (
    select recipient.user_id, coalesce((case when $3::text is null then to_jsonb(m) ->> $4::text
      else m."byGame" -> $3::text ->> $4::text end)::bigint,0) as value
    from recipients recipient
    cross join lateral (${achievementMetricsQuery.replaceAll("$1", "recipient.user_id")}) m
  )
  insert into achievement_unlocks(user_id,level_id,unlocked_at)
  select progress.user_id,level.id,coalesce(prior.unlocked_at,statement_timestamp())
  from progress cross join jsonb_to_recordset($2::jsonb) as level(id uuid,target bigint,"previousId" uuid)
  left join achievement_unlocks prior on prior.user_id=progress.user_id and prior.level_id=level."previousId"
  where progress.value>=level.target and ($5::boolean or prior.level_id is not null)
  on conflict(user_id,level_id) do nothing`,
    [id, JSON.stringify(levels), input.gameId ?? null, input.metric, input.active]);
}

export async function changeAchievementStatus(pool: Pool, actorId: string, hash: string, id: string, version: number, action: "archive" | "restore" | "delete") {
  return adminTransaction(pool, actorId, hash, null, async client => {
    await client.query("select pg_advisory_xact_lock(47851235)");
    const { rows: [row] } = await client.query(`${selection} where d.id=$1 for update of d`, [id]);
    if (!row) throw new ManagementError(404, "NOT_FOUND", "Conquista não encontrada.");
    const before = project(row);
    if (before.version !== version) throw new ManagementError(409, "VERSION_CONFLICT", "A conquista foi alterada. Recarregue a página.");
    if (action === "delete") {
      if (before.hasGrants || before.levels.some(level => level.locked)) {
        throw new ManagementError(409, "ACHIEVEMENT_AWARDED", "Esta conquista já foi concedida. Arquive-a para retirar de todos.");
      }
      await client.query("delete from achievement_levels where achievement_id=$1", [id]);
      await client.query("delete from achievement_definitions where id=$1", [id]);
      await audit(client, actorId, id, "achievement.deleted", "", { before });
    } else {
      const archive = action === "archive";
      if (archive === Boolean(before.archivedAt)) return { ok: true };
      await client.query(`update achievement_definitions set
        archived_at=case when $2 then clock_timestamp() else null end,active=not $2,version=version+1 where id=$1`, [id, archive]);
      const after = project((await client.query(`${selection} where d.id=$1`, [id])).rows[0]);
      await audit(client, actorId, id, archive ? "achievement.archived" : "achievement.restored", "", { before, after });
    }
    return { ok: true };
  });
}

export async function readOwnAchievements(pool: Pool, userId: string, hash: string) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Account/session precede catalog locks, matching adminTransaction and deletion paths.
    const user = await client.query("select id from users where id=$1 and status='active' for share", [userId]);
    const session = await client.query("select 1 from sessions where user_id=$1 and token_hash=$2 and expires_at>clock_timestamp() and idle_expires_at>clock_timestamp() for share", [userId,hash]);
    if (!user.rows.length || !session.rows.length) throw new ManagementError(401, "UNAUTHENTICATED", "Entre para consultar suas conquistas.");
    await lockAchievementProgress(client, userId);
    const { active, value, stats } = await reconcileAchievementProgress(client, userId);
    const unlocked = await client.query<{level_id: string; unlocked_at: Date}>("select level_id,unlocked_at from achievement_unlocks where user_id=$1", [userId]);
    const dates = new Map(unlocked.rows.map(row=>[row.level_id,row.unlocked_at.toISOString()]));
    const result = achievementsSchema.parse({ stats, items: active.map(item=>({
      id:item.id, name:item.name, icon:item.icon, imageUrl:item.imageUrl, color:item.color, iconNode:lucideIconNodes[item.icon], metric:item.metric, gameId:item.gameId, current:value(item),
      levels: item.levels.map(({ id, target, description, color, imageUrl, icon }) => ({
        id, target, description, color, imageUrl, icon, iconNode: icon ? lucideIconNodes[icon] : null, unlockedAt: dates.get(id) ?? null,
      })),
    })) });
    await client.query("commit");
    return result;
  } catch(error) { await client.query("rollback"); throw error; } finally { client.release(); }
}

async function lockAchievementProgress(client: PoolClient, userId: string) {
  await client.query("select pg_advisory_xact_lock_shared(47851235)");
  await client.query("select pg_advisory_xact_lock(hashtextextended($1,47851235))", [userId]);
}

async function reconcileAchievementProgress(client: PoolClient, userId: string) {
  const { items } = await readAchievementDefinitions(client);
  const { metrics, byGame, stats } = await readAchievementMetrics(client, userId);
  const { rows: revoked } = await client.query<{ achievement_id: string }>(
    "select achievement_id from achievement_revocations where user_id=$1", [userId]);
  const blocked = new Set(revoked.map(row => row.achievement_id));
  const active = items.filter(item => item.active && !item.archivedAt && !blocked.has(item.id));
  const value = (item: AchievementDefinition) => item.gameId ? byGame[item.gameId]?.[item.metric] ?? 0 : metrics[item.metric];
  const eligible = active.flatMap(item => item.levels.filter(level => value(item) >= level.target).map(level => level.id));
  const awarded = eligible.length ? (await client.query<{id: string; name: string}>(`with granted as (
    insert into achievement_unlocks(user_id,level_id) select $1,unnest($2::uuid[])
    on conflict(user_id,level_id) do nothing returning level_id
  ) select distinct d.id,d.name from granted join achievement_levels l on l.id=granted.level_id
    join achievement_definitions d on d.id=l.achievement_id`, [userId, eligible])).rows : [];
  return { active, value, stats, awarded };
}

export async function reconcileOnlineAchievements(client: PoolClient, userId: string) {
  const due = "emblem_preferences.reconciled_at is null or emblem_preferences.reconciled_at <= clock_timestamp()-interval '1 minute'";
  const recent = await client.query(`select 1 from emblem_preferences where user_id=$1 and not (${due})`, [userId]);
  if (recent.rows.length) return [];
  await lockAchievementProgress(client, userId);
  const tick = await client.query(`insert into emblem_preferences(user_id,reconciled_at) values($1,clock_timestamp())
    on conflict(user_id) do update set reconciled_at=excluded.reconciled_at where ${due}
    returning user_id`, [userId]);
  return tick.rows.length ? (await reconcileAchievementProgress(client, userId)).awarded : [];
}
