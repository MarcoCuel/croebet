import type { Pool, PoolClient } from "pg";
import type { z } from "zod";
import { dixitDeckEditorSchema, dixitDeckSnapshotSchema, dixitMinimumCards, socialSettings, type dixitDeckWriteSchema } from "@croebet/shared";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";
import { SetupUnavailable, type GameSetup } from "../matches/driver.ts";

async function verifyGame(db: Pool | PoolClient, gameId: string) {
  const { rowCount } = await db.query("select 1 from games where id=$1 and module_id='dixit' and deleted_at is null", [gameId]);
  if (!rowCount) throw new ManagementError(404, "NOT_FOUND", "Jogo não encontrado.");
}

async function editor(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query(`
    select dixit_decks.revision, published.version as "publishedVersion", published.revision as "publishedRevision",
      (select count(*)::int from dixit_deck_cards where dixit_deck_cards.version=published.version and published.version>0) as "publishedCount",
      coalesce((select jsonb_agg(jsonb_build_object('mediaId', m.id, 'alt', c.alt, 'name', m.name,
        'width', m.width, 'height', m.height) order by c.position)
        from dixit_deck_cards c join media_assets m on c.media_id=m.id where c.version=0), '[]') as cards
    from dixit_decks cross join (select version, revision from dixit_decks order by version desc limit 1) published
    where dixit_decks.version=0`);
  return dixitDeckEditorSchema.parse(row);
}

export async function readDixitDeck(pool: Pool, gameId: string) {
  await verifyGame(pool, gameId);
  return editor(pool);
}

async function publishVersion(client: PoolClient, version: number, revision: number, source: number, excludedMediaId: string | null = null) {
  await client.query("insert into dixit_decks(version, revision) values ($1, $2)", [version, revision]);
  await client.query(`insert into dixit_deck_cards(version, position, media_id, alt)
    select $1, position, media_id, alt from dixit_deck_cards
    where version=$2 and media_id is distinct from $3::uuid`, [version, source, excludedMediaId]);
  await client.query("select pg_notify('croebet_matches', $1)", [JSON.stringify({ kind: "catalog" })]);
}

// Runs under the same administrative lock as publication and match start.
export async function unlinkDixitMedia(client: PoolClient, mediaId: string) {
  const { rows: [published] } = await client.query<{ version: number; revision: number; draft_revision: number }>(`
    select published.version, published.revision, draft.revision as draft_revision
    from dixit_decks draft cross join (select version, revision from dixit_decks order by version desc limit 1) published
    where draft.version=0 and published.version>0
      and exists(select 1 from dixit_deck_cards where version=published.version and media_id=$1)`, [mediaId]);
  const draftRemoved = !!(await client.query("delete from dixit_deck_cards where version=0 and media_id=$1", [mediaId])).rowCount;
  if (draftRemoved) await client.query("update dixit_decks set revision=revision+1 where version=0");
  if (published) {
    const draftWasPublished = published.revision === published.draft_revision;
    const revision = published.revision + (draftWasPublished && draftRemoved ? 1 : 0);
    await publishVersion(client, published.version + 1, revision, published.version, mediaId);
  }
  return { draftRemoved, publishedVersion: published ? published.version + 1 : null };
}

export function saveDixitDeck(pool: Pool, actorId: string, hash: string, gameId: string, input: z.infer<typeof dixitDeckWriteSchema>) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    await verifyGame(client, gameId);
    const before = await editor(client);
    if (input.revision !== before.revision) {
      throw new ManagementError(409, "VERSION_CONFLICT", "O baralho foi alterado. Reabra o editor para continuar.");
    }
    if (input.publish && input.cards.length < dixitMinimumCards(3)) {
      throw new ManagementError(400, "DIXIT_DECK_TOO_SMALL", `Adicione pelo menos ${dixitMinimumCards(3)} cartas para publicar.`);
    }
    const ids = input.cards.map(card => card.mediaId);
    const media = await client.query("select id from media_assets where id=any($1::uuid[]) and state='ready'", [ids]);
    if (media.rowCount !== ids.length) {
      throw new ManagementError(409, "MEDIA_UNAVAILABLE", "Uma das imagens está indisponível. Remova a imagem ou selecione outra.");
    }
    await client.query("update dixit_decks set revision=revision+1 where version=0");
    await client.query("delete from dixit_deck_cards where version=0");
    await client.query(`insert into dixit_deck_cards(version, position, media_id, alt)
      select 0, ordinal-1, media_id, alt from unnest($1::uuid[], $2::text[]) with ordinality as cards(media_id, alt, ordinal)`,
    [ids, input.cards.map(card => card.alt)]);
    if (input.publish) await publishVersion(client, before.publishedVersion + 1, before.revision + 1, 0);
    const after = await editor(client);
    await audit(client, actorId, gameId, input.publish ? "dixit.deck.published" : "dixit.deck.saved",
      input.publish ? "Publicação do baralho" : "Edição do baralho", { before, after });
    return after;
  });
}

export async function publishedDixitPlayerLimit(client: PoolClient) {
  const { rows: [{ count }] } = await client.query<{ count: number }>(`
    select count(*)::int as count from dixit_deck_cards
    where version=(select max(version) from dixit_decks where version>0)`);
  const { min, max } = socialSettings.dixit;
  for (let players = max; players >= min; players--) {
    if (count >= dixitMinimumCards(players)) return players;
  }
  return 0;
}

export async function prepareDixitSetup(client: PoolClient, setup: GameSetup): Promise<GameSetup> {
  const { rows: [row] } = await client.query(`
    select version, jsonb_agg(jsonb_build_object('mediaId', media_id, 'alt', alt) order by position) as cards
    from dixit_deck_cards where version=(select max(version) from dixit_decks where version>0) group by version`);
  const minimum = dixitMinimumCards(setup.setup.length);
  if (!row || row.cards.length < minimum) {
    throw new SetupUnavailable("DIXIT_DECK_TOO_SMALL", `Publique um baralho do Dixit com pelo menos ${minimum} cartas para esta mesa.`);
  }
  return { ...setup, content: dixitDeckSnapshotSchema.parse(row) };
}

