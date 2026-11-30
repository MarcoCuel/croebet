import type { Pool, PoolClient } from "pg";
import type { z } from "zod";
import { emblemSchema, emblemCatalogSchema, emblemCollectionSchema, emblemRecipientsSchema, earnedEmblemSchema, publicEmblemSchema, type distributeEmblemSchema, type emblemWriteSchema, type IconName } from "@croebet/shared";
import { lucideIconNodes } from "@croebet/shared/lucide-icon-nodes";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";
import { validateMediaReferences } from "../media/service.ts";

type Client = Pick<Pool | PoolClient, "query">;
type EmblemRow = {
  id: string; name: string; description: string; image_url: string; icon: IconName; color: string | null; active: boolean;
  archived_at: Date | null; has_grants: boolean;
  coupon_id: string | null; future_redemptions: boolean; presence_starts_at: Date | null; presence_ends_at: Date | null; version: number;
};

function project(row: EmblemRow) {
  return emblemSchema.parse({
    id: row.id, name: row.name, description: row.description, imageUrl: row.image_url, icon: row.icon, color: row.color,
    active: row.active && !row.archived_at, archivedAt: row.archived_at?.toISOString() ?? null, hasGrants: row.has_grants,
    couponId: row.coupon_id, futureRedemptions: row.future_redemptions, version: row.version,
    presenceWindow: row.presence_starts_at && row.presence_ends_at
      ? { start: row.presence_starts_at.toISOString(), end: row.presence_ends_at.toISOString() }
      : null,
  });
}

const emblemProjection = "select e.*, exists(select 1 from emblem_grants where emblem_id=e.id and revoked_at is null) as has_grants from emblems e";

export async function readEmblemCatalog(pool: Pool) {
  const { rows } = await pool.query<EmblemRow>(`${emblemProjection} order by lower(name),id`);
  return emblemCatalogSchema.parse({ items: rows.map(project) });
}

export async function readEmblem(client: Client, id: string) {
  const { rows: [row] } = await client.query<EmblemRow>(`${emblemProjection} where e.id=$1`, [id]);
  if (!row) throw new ManagementError(404, "NOT_FOUND", "Emblema não encontrado.");
  return project(row);
}

export async function saveEmblem(pool: Pool, actorId: string, hash: string, id: string | null, input: z.infer<typeof emblemWriteSchema>) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    const before = id ? await readEmblem(client, id) : null;
    if ((before?.version ?? 0) !== input.version) throw new ManagementError(409, "VERSION_CONFLICT", "O emblema mudou. Recarregue antes de salvar.");
    if (before?.archivedAt) throw new ManagementError(409, "EMBLEM_ARCHIVED", "Este emblema está arquivado.");
    if (input.couponId && !(await client.query("select 1 from coupons where id=$1 for share", [input.couponId])).rows.length) {
      throw new ManagementError(404, "COUPON_NOT_FOUND", "Cupom não encontrado.");
    }
    await validateMediaReferences(client, [input.imageUrl]);
    const color = input.color === undefined ? before?.color ?? null : input.color;
    const fields = [input.name, input.description, input.imageUrl, input.icon, input.active, input.couponId,
      input.futureRedemptions, input.presenceWindow?.start ?? null, input.presenceWindow?.end ?? null, color];
    const { rows: [row] } = await client.query<{ id: string }>(id
      ? `update emblems set name=$1,description=$2,image_url=$3,icon=$4,active=$5,coupon_id=$6,future_redemptions=$7,
          presence_starts_at=$8,presence_ends_at=$9,color=$10,version=version+1 where id=$11 returning id`
      : `insert into emblems(name,description,image_url,icon,active,coupon_id,future_redemptions,presence_starts_at,presence_ends_at,color)
          values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, id ? [...fields, id] : fields);
    const after = await readEmblem(client, row.id);
    await audit(client, actorId, after.id, id ? "emblem.updated" : "emblem.created", "", { before, after });
    return after;
  });
}

export async function removeEmblem(pool: Pool, actorId: string, hash: string, id: string, version: number, archive: boolean) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    // Lock against automatic grants before reading the distribution history.
    await client.query("select id from emblems where id=$1 for update", [id]);
    const before = await readEmblem(client, id);
    if (before.version !== version) throw new ManagementError(409, "VERSION_CONFLICT", "O emblema foi alterado. Recarregue a página.");
    if (archive) {
      if (before.archivedAt) return { ok: true };
      await client.query("update emblems set archived_at=clock_timestamp(),active=false,version=version+1 where id=$1", [id]);
      const after = await readEmblem(client, id);
      await audit(client, actorId, id, "emblem.archived", "", { before, after });
    } else {
      if (before.hasGrants) {
        throw new ManagementError(409, "EMBLEM_AWARDED", "Revogue as concessões em “Quem recebeu” antes de excluir a conquista, ou arquive-a.");
      }
      await client.query("delete from emblem_grants where emblem_id=$1 and revoked_at is not null", [id]);
      await client.query("delete from emblems where id=$1", [id]);
      await audit(client, actorId, id, "emblem.deleted", "", { before });
    }
    return { ok: true };
  });
}

export async function revokeEmblem(pool: Pool, actorId: string, hash: string, id: string, userId: string, reason: string) {
  return adminTransaction(pool, actorId, hash, userId, async client => {
    await client.query("select id from emblems where id=$1 for update", [id]);
    const emblem = await readEmblem(client, id);
    const { rows: [grant] } = await client.query(`update emblem_grants set revoked_at=clock_timestamp()
      where emblem_id=$1 and user_id=$2 and revoked_at is null returning source,source_id,earned_at,revoked_at`, [id, userId]);
    if (!grant) return { ok: true };
    await client.query("update emblem_preferences set showcase=array_remove(showcase,$1) where user_id=$2", [id, userId]);
    await audit(client, actorId, id, "emblem.revoked", reason, { userId, name: emblem.name, grant });
    return { ok: true };
  });
}

export async function readEmblemRecipients(pool: Pool, id: string, offset: number, couponHistory: boolean, before: string | null) {
  const emblem = await readEmblem(pool, id);
  const cutoff = before ?? (await pool.query<{ now: Date }>("select clock_timestamp() as now")).rows[0].now.toISOString();
  const candidates = couponHistory
    ? `select u.id,u.username,g.earned_at,g.source
       from coupon_redemptions r join wallet_accounts w on w.id=r.account_id join users u on u.id=w.user_id
       left join emblem_grants g on g.emblem_id=$1 and g.user_id=u.id
       where r.coupon_id=$2 and r.created_at <= $3 and u.status='active' and g.revoked_at is null`
    : `select u.id,u.username,g.earned_at,g.source from emblem_grants g join users u on u.id=g.user_id where g.emblem_id=$1 and g.revoked_at is null`;
  const values = couponHistory ? [id, emblem.couponId, cutoff] : [id];
  return readRecipientPage(pool, candidates, values, offset, cutoff);
}

export async function readAchievementRecipients(pool: Pool, id: string, offset: number) {
  const { rows: [definition] } = await pool.query<{ now: Date }>(
    "select statement_timestamp() as now from achievement_definitions where id=$1", [id]);
  if (!definition) throw new ManagementError(404, "NOT_FOUND", "Conquista não encontrada.");
  return readRecipientPage(pool, `select u.id,u.username,min(a.unlocked_at) as earned_at,'progress' as source
    from achievement_unlocks a join achievement_levels l on l.id=a.level_id join users u on u.id=a.user_id
    where l.achievement_id=$1 group by u.id,u.username`, [id], offset, definition.now.toISOString());
}

async function readRecipientPage(pool: Pool, candidates: string, values: (string | null)[], offset: number, cutoff: string) {
  const paging = values.length + 1;
  const { rows: [row] } = await pool.query(`with candidates as (${candidates})
    select count(*)::int as total,count(*) filter (where earned_at is null)::int as pending,
      (select coalesce(jsonb_agg(to_jsonb(page) order by lower(page.username),page.id),'[]'::jsonb) from
        (select * from candidates order by lower(username),id limit 50 offset $${paging}) page) as items
    from candidates`, [...values, offset]);
  return emblemRecipientsSchema.parse({
    total: row.total, pending: row.pending, hasMore: offset + row.items.length < row.total, before: cutoff,
    items: row.items.map((item: { id: string; username: string; earned_at: string | null; source: string | null }) =>
      ({ id: item.id, username: item.username, earnedAt: item.earned_at ? new Date(item.earned_at).toISOString() : null, source: item.source })),
  });
}

export async function distributeEmblem(pool: Pool, actorId: string, hash: string, id: string, input: z.infer<typeof distributeEmblemSchema>) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    const emblem = await readEmblem(client, id);
    if (emblem.archivedAt) throw new ManagementError(409, "EMBLEM_ARCHIVED", "Este emblema está arquivado.");
    if (!emblem.active) throw new ManagementError(409, "EMBLEM_PAUSED", "Ative o emblema antes de distribuir.");
    const result = input.type === "manual"
      ? await client.query<{ user_id: string }>(`insert into emblem_grants(emblem_id,user_id,source)
          select $1,id,'manual' from users where id=any($2::uuid[]) and status='active' order by id
          on conflict do nothing returning user_id`, [id, input.ids])
      : await grantCouponHistory(client, emblem, input);
    if (result.rows.length) {
      await audit(client, actorId, id, "emblem.distributed", input.type === "manual" ? input.reason : "Resgates anteriores",
        { type: input.type, granted: result.rows.length, ...(input.type === "manual"
          ? { recipients: result.rows.map(row => row.user_id) }
          : { couponId: emblem.couponId, before: input.before }) });
    }
    return { granted: result.rows.length };
  });
}

async function grantCouponHistory(client: PoolClient, emblem: z.infer<typeof emblemSchema>, input: Extract<z.infer<typeof distributeEmblemSchema>, { type: "couponHistory" }>) {
  if (!emblem.couponId || emblem.version !== input.version) {
    throw new ManagementError(409, "VERSION_CONFLICT", "Atualize a prévia antes de distribuir.");
  }
  return client.query<{ user_id: string }>(`insert into emblem_grants(emblem_id,user_id,source,source_id)
    select $1,u.id,'couponHistory',r.id from coupon_redemptions r join wallet_accounts w on w.id=r.account_id
    join users u on u.id=w.user_id where r.coupon_id=$2 and r.created_at <= least($3::timestamptz,clock_timestamp())
      and u.status='active' order by u.id
    on conflict do nothing returning user_id`, [emblem.id, emblem.couponId, input.before]);
}

export async function grantCouponEmblems(client: PoolClient, userId: string, couponId: string, redemptionId: string) {
  const { rows } = await client.query<{ id: string; name: string }>(`with granted as (
    insert into emblem_grants(emblem_id,user_id,source,source_id)
    select id,$1,'coupon',$3 from emblems where coupon_id=$2 and active and archived_at is null and future_redemptions order by id for key share
    on conflict do nothing returning emblem_id
  ) select e.id,e.name from granted join emblems e on e.id=granted.emblem_id order by e.id`, [userId, couponId, redemptionId]);
  return rows;
}

export async function recordEmblemPresence(client: PoolClient, userId: string) {
  const { rows } = await client.query<{ id: string; name: string }>(`with pulse as (select clock_timestamp() as at), day as (
    insert into member_access_days(user_id,day) select $1,(at at time zone 'America/Sao_Paulo')::date from pulse
    on conflict do nothing returning day
  ), granted as (
    insert into emblem_grants(emblem_id,user_id,source)
    select e.id,$1,'presence' from emblems e cross join pulse
    where e.active and e.archived_at is null and pulse.at >= e.presence_starts_at and pulse.at < e.presence_ends_at order by e.id for key share of e
    on conflict do nothing returning emblem_id
  ) select e.id,e.name from granted join emblems e on e.id=granted.emblem_id order by e.id`, [userId]);
  return rows;
}

const collection = `with earned as (
  select e.id,e.name,e.description,e.image_url,e.icon,e.color,null::int as level,g.earned_at
  from emblem_grants g join emblems e on e.id=g.emblem_id where g.user_id=$1 and g.revoked_at is null
  union all
  (select distinct on (d.id) d.id,d.name,l.description,
    coalesce(nullif(l.image_url,''),case when l.icon is null then d.image_url else '' end),
    coalesce(l.icon,d.icon),coalesce(l.color,d.color),
    (select count(*)::int from achievement_levels milestone where milestone.achievement_id=d.id and milestone.target<=l.target),
    min(u.unlocked_at) over(partition by d.id)
  from achievement_unlocks u join achievement_levels l on l.id=u.level_id
  join achievement_definitions d on d.id=l.achievement_id where u.user_id=$1
  order by d.id, l.target desc)
)`;

export async function readEmblemCollection(client: Client, userId: string) {
  const { rows: [row] } = await client.query(`${collection}
    select coalesce((select showcase from emblem_preferences where user_id=$1),'{}') as showcase,
      (select seen_at from emblem_preferences where user_id=$1) as seen_at,
      coalesce(jsonb_agg(to_jsonb(earned) order by earned_at desc,id),'[]'::jsonb) as items from earned`, [userId]);
  return emblemCollectionSchema.parse({ showcase: row.showcase, items: row.items.map((item: EarnedRow) => earnedEmblem(item, row.seen_at)) });
}

type EarnedRow = {
  id: string; name: string; description: string; image_url: string; icon: IconName;
  color: string | null; level: number | null; earned_at: Date | string;
};
function earnedEmblem(row: EarnedRow, seenAt: Date | null) {
  const earnedAt = new Date(row.earned_at);
  return earnedEmblemSchema.parse({
    id: row.id, name: row.name, description: row.description, imageUrl: row.image_url, iconNode: lucideIconNodes[row.icon],
    color: row.color, level: row.level, earnedAt: earnedAt.toISOString(), isNew: !seenAt || earnedAt > seenAt,
  });
}

const publicProjection = publicEmblemSchema.strip();
const publicEmblem = (row: EarnedRow) => publicProjection.parse(earnedEmblem(row, null));

export async function readEmblemShowcase(client: Client, userId: string) {
  const { rows: [row] } = await client.query<{ has_emblems: boolean; items: EarnedRow[] }>(`${collection}
    select exists(select 1 from earned) as has_emblems,
      (select coalesce(jsonb_agg(to_jsonb(earned) order by featured.position),'[]'::jsonb)
        from emblem_preferences p cross join lateral unnest(p.showcase) with ordinality as featured(id,position)
        join earned on earned.id=featured.id where p.user_id=$1) as items`, [userId]);
  return { emblems: row.items.map(publicEmblem), hasEmblems: row.has_emblems };
}

export async function readPublicEmblemGallery(client: Client, username: string) {
  const { rows: [user] } = await client.query<{ id: string }>("select id from users where lower(username)=$1 and status='active'", [username.toLowerCase()]);
  if (!user) return null;
  const { rows } = await client.query<EarnedRow>(`${collection} select * from earned order by earned_at desc,id`, [user.id]);
  return { items: rows.map(publicEmblem) };
}

export async function saveEmblemShowcase(pool: Pool, userId: string, ids: string[]) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Stabilize ownership against administrative revocation before validating the selection.
    const user = await client.query("select id from users where id=$1 and status='active' for share", [userId]);
    if (!user.rows.length) throw new ManagementError(409, "EMBLEM_NOT_OWNED", "Escolha apenas emblemas da sua coleção.");
    const { rows } = await client.query<{ showcase: string[] }>(`${collection}
      insert into emblem_preferences(user_id,showcase)
      select $1,$2::uuid[] where not exists(
        select 1 from unnest($2::uuid[]) as requested(id) where not exists(select 1 from earned where earned.id=requested.id))
      on conflict(user_id) do update set showcase=excluded.showcase returning showcase`, [userId, ids]);
    if (!rows.length) throw new ManagementError(409, "EMBLEM_NOT_OWNED", "Escolha apenas emblemas da sua coleção.");
    await client.query("commit");
    return { ids: rows[0].showcase };
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function markEmblemsSeen(pool: Pool, userId: string, through: string) {
  await pool.query(`insert into emblem_preferences(user_id,seen_at)
    select id,least($2::timestamptz,clock_timestamp()) from users where id=$1 and status='active'
    on conflict(user_id) do update set seen_at=greatest(emblem_preferences.seen_at,excluded.seen_at)`, [userId, through]);
  return { ok: true };
}
