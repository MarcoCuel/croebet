import type { Pool, PoolClient } from "pg";
import {
  spyfallLocationEditorSchema, type spyfallLocationWriteSchema,
} from "@croebet/shared";
import type { z } from "zod";
import { adminTransaction, audit, ManagementError } from "../../admin/service.ts";
import { validateMediaReferences } from "../../media/service.ts";
import { SetupUnavailable, type GameSetup } from "../../matches/driver.ts";

const fields = 'id, name, category, icon, image_url as "imageUrl", identities, active, version';
const minimumLocations = 2;

async function verifyGame(db: Pool | PoolClient, gameId: string) {
  const { rowCount } = await db.query("select 1 from games where id=$1 and module_id='spyfall' and deleted_at is null", [gameId]);
  if (!rowCount) throw new ManagementError(404, "NOT_FOUND", "Jogo não encontrado.");
}

async function catalog(db: Pool | PoolClient, activeOnly = false) {
  const { rows } = await db.query(`select ${fields} from spyfall_locations ${activeOnly ? "where active" : ""} order by position`);
  return spyfallLocationEditorSchema.parse(rows);
}

export async function readSpyfallLocations(pool: Pool, gameId: string) {
  await verifyGame(pool, gameId);
  return catalog(pool);
}

export function saveSpyfallLocation(pool: Pool, actor: string, hash: string, gameId: string, input: z.infer<typeof spyfallLocationWriteSchema>) {
  return adminTransaction(pool, actor, hash, null, async client => {
    await verifyGame(client, gameId);
    const locations = await catalog(client);
    const before = input.action === "create" ? undefined : locations.find(location => location.id === input.id);
    if (input.action !== "create") {
      if (!before) throw new ManagementError(404, "NOT_FOUND", "Local não encontrado.");
      if (before.version !== input.version) {
        throw new ManagementError(409, "VERSION_CONFLICT", "O local foi alterado. Atualize a página e tente novamente.");
      }
      if (before.active && (input.action === "delete" || !input.active) &&
        locations.filter(location => location.active).length <= minimumLocations) {
        throw new ManagementError(409, "SPYFALL_LOCATIONS_TOO_FEW", "Mantenha pelo menos dois locais ativos para jogar.");
      }
    }
    let locationId: string;
    if (input.action === "delete") {
      locationId = input.id;
      await client.query("delete from spyfall_locations where id=$1", [locationId]);
    } else {
      const { name, category, icon, imageUrl, identities, active } = input;
      if (imageUrl?.startsWith("/games/spyfall/") && imageUrl !== before?.imageUrl) {
        throw new ManagementError(400, "INVALID_IMAGE", "Selecione a imagem na biblioteca de mídia.");
      }
      await validateMediaReferences(client, [imageUrl]);
      if (locations.some(location => location.id !== before?.id && location.name.toLowerCase() === name.toLowerCase())) {
        throw new ManagementError(409, "SPYFALL_LOCATION_NAME", "Já existe um local com esse nome.");
      }
      const values = [name, category, icon, imageUrl, identities, active];
      if (input.action === "create") {
        const { rows: [row] } = await client.query<{ id: string }>(`
          insert into spyfall_locations(name,category,icon,image_url,identities,active)
          values($1,$2,$3,$4,$5,$6) returning id`, values);
        locationId = row.id;
      } else {
        locationId = input.id;
        await client.query(`update spyfall_locations set name=$1,category=$2,icon=$3,image_url=$4,identities=$5,active=$6,
          version=version+1 where id=$7`, [...values, locationId]);
      }
    }
    const after = await catalog(client);
    await audit(client, actor, locationId, `spyfall.location.${input.action}`, "Gerenciamento de local do Spyfall",
      { gameId, before, after: after.find(location => location.id === locationId) });
    return after;
  });
}

export async function prepareSpyfallSetup(client: PoolClient, setup: GameSetup): Promise<GameSetup> {
  const locations = await catalog(client, true);
  if (locations.length < minimumLocations) {
    throw new SetupUnavailable("SPYFALL_LOCATIONS_TOO_FEW", "Ative pelo menos dois locais do Spyfall no painel administrativo.");
  }
  return { ...setup, content: locations };
}
