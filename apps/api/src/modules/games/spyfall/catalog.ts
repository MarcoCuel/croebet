import type { Pool, PoolClient } from "pg";
import {
  spyfallLocationEditorSchema, type SpyfallLocationImport, type SpyfallLocationImportResult, type spyfallLocationWriteSchema,
} from "@croebet/shared";
import type { z } from "zod";
import { adminTransaction, audit, ManagementError } from "../../admin/service.ts";
import { validateMediaReferences } from "../../media/service.ts";
import { SetupUnavailable, type GameSetup } from "../../matches/driver.ts";

const fields = 'id, name, image_url as "imageUrl", identities, active, version';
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

async function validateLocationImage(client: PoolClient, imageUrl: string | null) {
  if (imageUrl?.startsWith("/games/spyfall/")) {
    throw new ManagementError(400, "INVALID_IMAGE", "Selecione a imagem na biblioteca de mídia.");
  }
  await validateMediaReferences(client, [imageUrl]);
}

async function insertLocation(client: PoolClient, { name, imageUrl, identities, active }: SpyfallLocationImport[number]) {
  const { rows: [row] } = await client.query<{ id: string }>(`
    insert into spyfall_locations(name,icon,image_url,identities,active)
    values($1,'map-pin',$2,$3,$4) returning id`, [name, imageUrl, identities, active]);
  return row.id;
}

export function importSpyfallLocations(pool: Pool, actor: string, hash: string, gameId: string, input: SpyfallLocationImport) {
  return adminTransaction(pool, actor, hash, null, async client => {
    await verifyGame(client, gameId);
    const locations = await catalog(client);
    const names = new Set(locations.map(location => location.name.toLowerCase()));
    const result: SpyfallLocationImportResult = { locations, imported: [], ignored: [], errors: [] };

    for (const location of input) {
      const key = location.name.toLowerCase();
      if (names.has(key)) {
        result.ignored.push(location.name);
        continue;
      }
      try {
        await validateLocationImage(client, location.imageUrl);
      } catch (error) {
        if (!(error instanceof ManagementError)) throw error;
        result.errors.push({ name: location.name, message: error.message });
        continue;
      }
      const id = await insertLocation(client, location);
      await audit(client, actor, id, "spyfall.location.create", "Importação de local do Spyfall",
        { gameId, after: { ...location, id, version: 1 } });
      names.add(key);
      result.imported.push(location.name);
    }

    if (result.imported.length) result.locations = await catalog(client);
    return result;
  });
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
    }
    let locationId: string;
    if (input.action === "delete") {
      locationId = input.id;
      await client.query("delete from spyfall_locations where id=$1", [locationId]);
    } else {
      const { name, imageUrl, identities, active } = input;
      await validateLocationImage(client, imageUrl);
      if (locations.some(location => location.id !== before?.id && location.name.toLowerCase() === name.toLowerCase())) {
        throw new ManagementError(409, "SPYFALL_LOCATION_NAME", "Já existe um local com esse nome.");
      }
      const values = [name, imageUrl, identities, active];
      if (input.action === "create") {
        locationId = await insertLocation(client, input);
      } else {
        locationId = input.id;
        await client.query(`update spyfall_locations set name=$1,image_url=$2,identities=$3,active=$4,
          version=version+1 where id=$5`, [...values, locationId]);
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
    throw new SetupUnavailable("SPYFALL_LOCATIONS_TOO_FEW", "Cadastre e ative pelo menos dois locais do Spyfall no painel administrativo.");
  }
  return { ...setup, content: locations };
}
