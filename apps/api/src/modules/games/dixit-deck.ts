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
        'width', m.width, 'height', m.height, 'available', m.state='ready') order by c.position)
        from dixit_deck_cards c join media_assets m on c.media_id=m.id where c.version=0), '[]') as cards
    from dixit_decks cross join (select version, revision from dixit_decks order by version desc limit 1) published
    where dixit_decks.version=0`);
  return dixitDeckEditorSchema.parse(row);
}

export async function readDixitDeck(pool: Pool, gameId: string) {
  await verifyGame(pool, gameId);
  return editor(pool);
}

async function publishVersion(client: PoolClient, version: number, revision: number) {
  await client.query("insert into dixit_decks(version, revision) values ($1, $2)", [version, revision]);
  await client.query(`insert into dixit_deck_cards(version, position, media_id, alt)
    select $1, position, media_id, alt from dixit_deck_cards where version=0`, [version]);
  await client.query("select pg_notify('croebet_matches', $1)", [JSON.stringify({ kind: "catalog" })]);
}

async function replaceArtwork(client: PoolClient, before: Awaited<ReturnType<typeof editor>>, input: z.infer<typeof dixitDeckWriteSchema>) {
  const replacements = input.replacements ?? [];
  if (!replacements.length) return;
  const previousIds = new Set(replacements.map(({ previousId }) => previousId));
  const mediaIds = new Set(replacements.map(({ mediaId }) => mediaId));
  const current = new Map(before.cards.map(card => [card.mediaId, card]));
  const next = new Set(input.cards.map(card => card.mediaId));
  if (!input.publish || previousIds.size !== replacements.length || mediaIds.size !== replacements.length ||
    replacements.some(({ previousId, mediaId }) => current.get(previousId)?.available !== false ||
      next.has(previousId) || current.has(mediaId) || !next.has(mediaId))) {
    throw new ManagementError(409, "INVALID_DIXIT_REPLACEMENT", "Confira quais imagens excluídas serão substituídas e salve novamente.");
  }
  const { rows: [{ conflict }] } = await client.query<{ conflict: boolean }>(`
    with corrections as (
      select * from unnest($1::uuid[], $2::uuid[]) as mapping(previous_id, media_id)
    ), affected_versions as (
      select distinct card.version from dixit_deck_cards card
      left join dixit_artwork_replacements art on art.previous_id=card.media_id
      join corrections on corrections.previous_id=coalesce(art.media_id, card.media_id)
      where card.version>0
    )
    select exists (
      select 1 from affected_versions
      join dixit_deck_cards card using (version)
      left join dixit_artwork_replacements art on art.previous_id=card.media_id
      left join corrections on corrections.previous_id=coalesce(art.media_id, card.media_id)
      group by card.version, coalesce(corrections.media_id, art.media_id, card.media_id)
      having count(*)>1
    ) as conflict`, [[...previousIds], [...mediaIds]]);
  if (conflict) {
    throw new ManagementError(409, "DIXIT_REPLACEMENT_DUPLICATE", "A substituição repetiria uma imagem em um baralho antigo. Escolha outra imagem.");
  }
  await client.query(`
    with corrections as (
      select * from unnest($1::uuid[], $2::uuid[]) as mapping(previous_id, media_id)
    )
    insert into dixit_artwork_replacements(previous_id, media_id)
    select previous_id, media_id from corrections
    union all
    select art.previous_id, corrections.media_id from dixit_artwork_replacements art
    join corrections on corrections.previous_id=art.media_id
    on conflict (previous_id) do update set media_id=excluded.media_id`, [[...previousIds], [...mediaIds]]);
}

export function saveDixitDeck(pool: Pool, actorId: string, hash: string, gameId: string, input: z.infer<typeof dixitDeckWriteSchema>) {
  return adminTransaction(pool, actorId, hash, null, async client => {
    await verifyGame(client, gameId);
    const before = await editor(client);
    if (input.revision !== before.revision) {
      throw new ManagementError(409, "VERSION_CONFLICT", "O baralho foi alterado. Reabra o editor para continuar.");
    }
    if (input.publish && input.cards.length < dixitMinimumCards(3)) {
      throw new ManagementError(400, "DIXIT_DECK_TOO_SMALL", `Adicione pelo menos ${dixitMinimumCards(3)} cartas para salvar o baralho.`);
    }
    const ids = input.cards.map(card => card.mediaId);
    const media = await client.query("select id from media_assets where id=any($1::uuid[]) and state='ready'", [ids]);
    if (media.rowCount !== ids.length) {
      throw new ManagementError(409, "MEDIA_UNAVAILABLE", "Uma das imagens está indisponível. Remova ou substitua a carta e tente novamente.");
    }
    await replaceArtwork(client, before, input);
    await client.query("update dixit_decks set revision=revision+1 where version=0");
    await client.query("delete from dixit_deck_cards where version=0");
    await client.query(`insert into dixit_deck_cards(version, position, media_id, alt)
      select 0, ordinal-1, media_id, alt from unnest($1::uuid[], $2::text[]) with ordinality as cards(media_id, alt, ordinal)`,
    [ids, input.cards.map(card => card.alt)]);
    if (input.publish) await publishVersion(client, before.publishedVersion + 1, before.revision + 1);
    const after = await editor(client);
    await audit(client, actorId, gameId, input.publish ? "dixit.deck.published" : "dixit.deck.saved",
      input.publish ? "Publicação do baralho" : "Edição do baralho", { before, after, replacements: input.replacements ?? [] });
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

