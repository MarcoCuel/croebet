import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Pool, PoolClient } from "pg";
import { mediaItemSchema, mediaListSchema, mediaUsagesSchema, type mediaUpdateSchema } from "@croebet/shared";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";
import type { ImageStorage } from "../storage/images.ts";
import { processMedia } from "./image.ts";
import { requireMediaFolder } from "./folders.ts";
export const mediaUrl = (id: string) => `/api/v1/media/${id}.webp`;
function urlPath(value: string) {
  try { return new URL(value, "https://media.invalid").pathname; }
  catch { return value; }
}

function project(row: Record<string, unknown>) {
  return mediaItemSchema.parse({ ...row, folderId: row.folder_id, url: mediaUrl(String(row.id)), createdAt: (row.created_at as Date).toISOString() });
}
export async function readMedia(pool: Pool, q: string, offset: number, folder?: string | null) {
  const params: unknown[] = [`%${q.replace(/[\\%_]/g, "\\$&")}%`, offset];
  if (folder) params.push(folder);
  const location = folder ? "and folder_id=$3" : folder === null ? "and folder_id is null" : "";
  const result = await pool.query(`select * from media_assets where state='ready' ${location}
    and (name ilike $1 or title ilike $1 or description ilike $1) order by created_at desc,id desc limit 25 offset $2`, params);
  return mediaListSchema.parse({ items: result.rows.slice(0, 24).map(project), hasMore: result.rows.length > 24 });
}
// All writers already share adminTransaction's governance lock, including deletion.
export async function validateMediaReferences(client: PoolClient, values: (string | null | undefined)[]) {
  for (const value of new Set(values.filter((v): v is string => !!v))) {
    const path = urlPath(value);
    if (!path.startsWith("/api/v1/media/")) continue;
    const match = /^\/api\/v1\/media\/([0-9a-f-]{36})\.webp$/.exec(path);
    if (!match || !(await client.query("select 1 from media_assets where id::text=$1 and state='ready'", [match[1]])).rows.length)
      throw new ManagementError(409, "MEDIA_UNAVAILABLE", "Esta imagem foi excluída ou está indisponível. Selecione outra na biblioteca.");
  }
}
export async function uploadMedia(pool: Pool, storage: ImageStorage, actorId: string, hash: string, input: Buffer, contentType: string, filename: string, folderId: string | null = null) {
  const image = await processMedia(input, contentType);
  const id = randomUUID();
  const name = filename.replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(0, 160) || "Imagem";
  await adminTransaction(pool, actorId, hash, null, async client => {
    await requireMediaFolder(client, folderId);
    await client.query("insert into media_assets(id,name,width,height,bytes,created_by,folder_id) values($1,$2,$3,$4,$5,$6,$7)", [id, name, image.width, image.height, image.data.length, actorId, folderId]);
  });
  // A durable uploading row makes a failed upload/finalization eligible for cleanup.
  await storage.put(`${id}.webp`, image.data);
  return adminTransaction(pool, actorId, hash, null, async client => {
    const result = await client.query("update media_assets set state='ready' where id=$1 and state='uploading' returning *", [id]);
    if (!result.rows[0]) throw new ManagementError(409, "MEDIA_UNAVAILABLE", "Envie a imagem novamente.");
    const item = project(result.rows[0]);
    await audit(client, actorId, id, "media.created", "Envio de imagem", { after: item });
    return item;
  });
}
export async function updateMedia(pool: Pool, actorId: string, hash: string, id: string, input: z.infer<typeof mediaUpdateSchema>) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    const before = (await client.query("select * from media_assets where id=$1 and state='ready' for update", [id])).rows[0];
    if (!before) throw new ManagementError(404, "NOT_FOUND", "Imagem não encontrada.");
    const result = await client.query("update media_assets set title=$2, description=$3 where id=$1 returning *", [id, input.title, input.description]);
    const item = project(result.rows[0]);
    await audit(client, actorId, id, "media.updated", "Edição de imagem", { before: project(before), after: item });
    return item;
  });
}

async function findMediaReferences(db: Pool | PoolClient, ids: string[]) {
  // Resolve URLs as reference validation does, including absolute URLs and normalized paths.
  const { rows } = await db.query<{ url: string; label: string }>(`
    with candidates(url,label) as (
      select image_url, 'Capa · ' || name from games
      union all select '/api/v1/media/' || image_id || '.webp', 'Loja · ' || name from shop_items
      union all select image_url, 'Spyfall · ' || name from spyfall_locations
      union all select seo->>'image', 'Compartilhamento · ' || name from games
      union all select image_url, 'Emblema · ' || name from emblems
      union all select image_url, 'Conquista · ' || name from achievement_definitions
      union all select l.image_url, 'Conquista · ' || a.name || ' (nível de ' || l.target || ')' from achievement_levels l join achievement_definitions a on a.id=l.achievement_id
      union all select seo->>'image', 'Página · ' || title from pages
      union all select data->>'image', 'SEO padrão do site' from seo_settings
      union all select data#>>'{home,image}', 'SEO da Home' from seo_settings
      union all select data#>>'{games,image}', 'SEO da página de jogos' from seo_settings
      union all select item->>'url', 'Menu · ' || coalesce(nullif(item->>'label',''), location)
        from navigation_menus cross join lateral jsonb_array_elements(items) as entries(item)
    ) select distinct url,label from candidates where url like any($1::text[]) order by label,url`, [ids.map(id => `%${id}.webp%`)]);
  const mediaIds = new Map(ids.map(id => [mediaUrl(id), id]));
  return rows.flatMap(row => {
    const id = mediaIds.get(urlPath(row.url));
    return id ? [{ ...row, id }] : [];
  });
}

export async function readMediaUsages(pool: Pool, ids: string[]) {
  const mediaIds = [...new Set(ids)];
  const [references, decks] = await Promise.all([
    findMediaReferences(pool, mediaIds),
    pool.query<{ id: string; draft: boolean; published: boolean; preserved: boolean }>(`
      select media_id as id, bool_or(version=0) as draft, bool_or(version>0 and version=(select max(version) from dixit_decks)) as published,
        bool_or(version>0) as preserved from dixit_deck_cards where media_id=any($1::uuid[]) group by media_id`, [mediaIds]),
  ]);
  const usages = new Map(mediaIds.map(id => [id, { id, labels: new Set<string>(), preservedForDixit: false, usedInDixitDeck: false }]));
  for (const reference of references) usages.get(reference.id)?.labels.add(reference.label);
  for (const deck of decks.rows) {
    const usage = usages.get(deck.id)!;
    usage.usedInDixitDeck = deck.draft || deck.published;
    if (usage.usedInDixitDeck) usage.labels.add("Dixit · Baralho");
    usage.preservedForDixit = deck.preserved;
  }
  return mediaUsagesSchema.parse(Array.from(usages.values(), usage => ({ ...usage, labels: [...usage.labels] })));
}

async function unlinkMedia(client: PoolClient, id: string) {
  const urls = [...new Set((await findMediaReferences(client, [id])).map(reference => reference.url))];
  if (!urls.length) return null;

  const { rows: [references] } = await client.query(`
    with changed_games as (
      update games set
        image_url=case when image_url=any($1::text[]) then null else image_url end,
        seo=case when seo->>'image'=any($1) then seo - 'image' - 'imageAlt' else seo end,
        version=version+1
      where image_url=any($1) or seo->>'image'=any($1) returning id
    ), changed_spyfall as (
      update spyfall_locations set image_url=null,version=version+1 where image_url=any($1) returning id
    ), changed_emblems as (
      update emblems set image_url='',version=version+1 where image_url=any($1) returning id
    ), changed_levels as (
      update achievement_levels set image_url='' where image_url=any($1) returning id,achievement_id
    ), changed_achievements as (
      update achievement_definitions set
        image_url=case when image_url=any($1) then '' else image_url end,version=version+1
      where image_url=any($1) or id in (select achievement_id from changed_levels) returning id
    ), changed_pages as (
      update pages set seo=seo - 'image' - 'imageAlt',version=version+1,updated_at=clock_timestamp()
      where seo->>'image'=any($1) returning id
    ), seo_without_image as (
      select id,case when data->>'image'=any($1) then data || '{"image":"","imageAlt":""}'::jsonb else data end as data
      from seo_settings
      where data->>'image'=any($1) or data#>>'{home,image}'=any($1) or data#>>'{games,image}'=any($1)
    ), seo_without_home_image as (
      select id,case when data#>>'{home,image}'=any($1) then data #- '{home,image}' #- '{home,imageAlt}' else data end as data
      from seo_without_image
    ), changed_seo as (
      update seo_settings s set
        data=case when source.data#>>'{games,image}'=any($1)
          then source.data #- '{games,image}' #- '{games,imageAlt}' else source.data end,
        version=s.version+1
      from seo_without_home_image source where s.id=source.id returning s.id
    ), changed_menus as (
      update navigation_menus set items=(
        select coalesce(jsonb_agg(item order by position), '[]'::jsonb)
        from jsonb_array_elements(items) with ordinality as entries(item,position)
        where (item->>'url'=any($1)) is not true
      ),version=version+1
      where exists(select 1 from jsonb_array_elements(items) as entries(item) where item->>'url'=any($1))
      returning location
    )
    select array(select id from changed_games) as games, array(select id from changed_emblems) as emblems,
      array(select id from changed_achievements) as achievements, array(select id from changed_levels) as levels,
      array(select id from changed_pages) as pages, exists(select 1 from changed_seo) as seo,
      array(select location from changed_menus) as menus,
      array(select id from changed_spyfall) as spyfall_locations`, [urls]);
  return references;
}

async function removeReadyMedia(client: PoolClient, actorId: string, id: string) {
  const row = (await client.query("select * from media_assets where id=$1 and state='ready' for update", [id])).rows[0];
  if (!row) return false;
  if ((await client.query("select 1 from shop_items where image_id=$1 limit 1", [row.id])).rows.length)
    throw new ManagementError(409, "SHOP_IMAGE_IN_USE", "Troque a imagem do item da loja antes de excluir esta arte.");
  const references = await unlinkMedia(client, row.id);
  const { rows: [{ state }] } = await client.query<{ state: "archived" | "deleted" }>(`
    update media_assets set state=case
      when exists(select 1 from dixit_deck_cards where media_id=$1) then 'archived'
      else 'deleted' end
    where id=$1 returning state`, [row.id]);
  await audit(client, actorId, row.id, "media.deleted", "Exclusão de imagem", { before: project(row), references, state });
  return true;
}

export async function deleteMedia(pool: Pool, actorId: string, hash: string, id: string) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    if (!await removeReadyMedia(client, actorId, id)) throw new ManagementError(404, "NOT_FOUND", "Imagem não encontrada.");
    return { ok: true as const };
  });
}

export async function deleteMediaBatch(pool: Pool, actorId: string, hash: string, ids: string[]) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    for (const id of new Set(ids)) await removeReadyMedia(client, actorId, id);
    return { ok: true as const };
  });
}
export async function cleanupMedia(pool: Pool, storage: ImageStorage, environment: string) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if ((await client.query("select environment from application_environment where id=1")).rows[0]?.environment !== environment) throw Error("Ambiente incompatível.");
    const rows = await client.query("select id from media_assets where state='deleted' or (state='uploading' and created_at < now()-interval '1 hour') order by created_at limit 20 for update skip locked");
    for (const { id } of rows.rows) {
      await storage.remove(`${id}.webp`);
      await client.query("delete from media_assets where id=$1", [id]);
    }
    await client.query("commit");
  } catch (error) { await client.query("rollback"); throw error; }
  finally { client.release(); }
}
