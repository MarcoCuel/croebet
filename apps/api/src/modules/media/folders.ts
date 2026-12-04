import type { Pool, PoolClient } from "pg";
import { mediaFolderSchema, mediaFoldersSchema, type MediaFolder } from "@croebet/shared";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";

const projection = 'id, parent_id as "parentId", name';

export async function readMediaFolders(pool: Pool) {
  const result = await pool.query(`select ${projection} from media_folders order by lower(name), id`);
  return mediaFoldersSchema.parse(result.rows);
}

export async function requireMediaFolder(client: PoolClient, folderId: string | null) {
  if (folderId === null) return;
  if (!(await client.query("select 1 from media_folders where id=$1", [folderId])).rowCount) {
    throw new ManagementError(404, "MEDIA_FOLDER_NOT_FOUND", "Pasta não encontrada.");
  }
}

async function readFolder(client: PoolClient, id: string) {
  const result = await client.query(`select ${projection} from media_folders where id=$1`, [id]);
  if (!result.rows.length) throw new ManagementError(404, "MEDIA_FOLDER_NOT_FOUND", "Pasta não encontrada.");
  return mediaFolderSchema.parse(result.rows[0]);
}

export async function saveMediaFolder(pool: Pool, actor: string, hash: string, id: string | null, input: Omit<MediaFolder, "id">) {
  return adminTransaction(pool, actor, hash, null, async client => {
    const before = id ? await readFolder(client, id) : null;
    await requireMediaFolder(client, input.parentId);
    if (before && input.parentId) {
      const cycle = await client.query(`with recursive ancestors(id, parent_id) as (
        select id, parent_id from media_folders where id=$1
        union select f.id, f.parent_id from media_folders f join ancestors a on f.id=a.parent_id
      ) select 1 from ancestors where id=$2`, [input.parentId, before.id]);
      if (cycle.rowCount) throw new ManagementError(409, "MEDIA_FOLDER_CYCLE", "Escolha um destino fora desta pasta e de suas subpastas.");
    }
    const duplicate = await client.query(`select 1 from media_folders
      where parent_id is not distinct from $1::uuid and lower(name)=lower($2) and id is distinct from $3::uuid`, [input.parentId, input.name, id]);
    if (duplicate.rowCount) throw new ManagementError(409, "MEDIA_FOLDER_DUPLICATE", "Já existe uma pasta com esse nome neste local.");
    if (before?.name === input.name && before.parentId === input.parentId) return before;
    const result = id
      ? await client.query(`update media_folders set parent_id=$1,name=$2 where id=$3 returning ${projection}`, [input.parentId, input.name, id])
      : await client.query(`insert into media_folders(parent_id,name) values($1,$2) returning ${projection}`, [input.parentId, input.name]);
    const folder = mediaFolderSchema.parse(result.rows[0]);
    await audit(client, actor, folder.id, before ? "media.folder.updated" : "media.folder.created", before ? "Edição de pasta de mídia" : "Criação de pasta de mídia", { before, after: folder });
    return folder;
  });
}

export async function deleteMediaFolder(pool: Pool, actor: string, hash: string, id: string) {
  return adminTransaction(pool, actor, hash, null, async client => {
    const folder = await readFolder(client, id);
    const duplicate = await client.query(`select child.name from media_folders child join media_folders sibling
      on sibling.parent_id is not distinct from $2::uuid and lower(sibling.name)=lower(child.name) and sibling.id<>$1
      where child.parent_id=$1 limit 1`, [folder.id, folder.parentId]);
    if (duplicate.rowCount) {
      throw new ManagementError(409, "MEDIA_FOLDER_DUPLICATE", `Já existe uma pasta chamada “${duplicate.rows[0].name}” no destino. Renomeie uma delas para continuar.`);
    }
    const { rows: images } = await client.query("update media_assets set folder_id=$2 where folder_id=$1 returning id", [folder.id, folder.parentId]);
    // Deleting and promoting in one statement frees the name before SQL checks the children’s foreign keys.
    const { rows: children } = await client.query(`with removed as (delete from media_folders where id=$1 returning id,parent_id)
      update media_folders child set parent_id=removed.parent_id from removed where child.parent_id=removed.id returning child.id`, [folder.id]);
    await audit(client, actor, folder.id, "media.folder.deleted", "Remoção de pasta de mídia", { folder, images, children });
    return { ok: true as const, parentId: folder.parentId };
  });
}

export async function moveMedia(pool: Pool, actor: string, hash: string, ids: string[], folderId: string | null) {
  return adminTransaction(pool, actor, hash, null, async client => {
    await requireMediaFolder(client, folderId);
    const uniqueIds = [...new Set(ids)];
    const { rows } = await client.query<{ id: string; folderId: string | null }>(
      'select id, folder_id as "folderId" from media_assets where id=any($1::uuid[]) and state=\'ready\' order by id for update', [uniqueIds],
    );
    if (rows.length !== uniqueIds.length) throw new ManagementError(409, "MEDIA_UNAVAILABLE", "Uma ou mais imagens estão indisponíveis. Atualize a seleção.");
    const changed = rows.filter(item => item.folderId !== folderId);
    if (changed.length) {
      await client.query("update media_assets set folder_id=$2 where id=any($1::uuid[])", [changed.map(item => item.id), folderId]);
      await audit(client, actor, changed[0].id, "media.moved", "Movimentação de imagens", { before: changed, folderId });
    }
    return { ids: uniqueIds };
  });
}
