import { equippedHat, equippedHatImage } from "../../shop/equipped-hat.ts";
import type { Pool, PoolClient } from "pg";
import type { z } from "zod";
import {
  normalizeWord, wordBankPageSchema, wordBankSettingsSchema, wordVoteListSchema,
  type wordAdminInputSchema, type wordBankQuerySchema, type wordSuggestionInputSchema, type wordVoteSchema,
} from "@croebet/shared";
import { ManagementError, adminTransaction, audit } from "../../admin/service.ts";
import { MatchError, matchTransaction } from "../../matches/service.ts";

import { avatarUrl } from "../../avatars/storage.ts";

const settingsFields = 'minimum_votes as "minimumVotes", approval_percent as "approvalPercent"';
type Settings = z.infer<typeof wordBankSettingsSchema>;
type Suggestion = { id: string; word: string; normalized: string; kind: "add" | "remove"; word_id: string | null; status: string };

async function settings(client: Pool | PoolClient, lock = false) {
  const { rows } = await client.query(`select ${settingsFields} from codenames_settings where id=1 ${lock ? "for update" : ""}`);
  return wordBankSettingsSchema.parse(rows[0]);
}

export async function readWordBank(pool: Pool, actor: string, query: z.infer<typeof wordBankQuerySchema>, admin = false) {
  const pageSize = admin ? 30 : 60;
  const key = normalizeWord(query.q);
  const args = [key, admin, pageSize + 1, query.offset];
  const [words, suggestions, config, totals] = await Promise.all([
    pool.query(`select id,word,active from codenames_words where (active or $2::boolean) and strpos(normalized,$1)>0 and ($5='all' or ($5='active' and active) or ($5='inactive' and not active))
      order by normalized,id limit $3 offset $4`, [...args, query.status ?? "all"]),
    pool.query(`select s.id,s.word,s.kind,s.status,u.username as author,u.display_name as "authorName",u.avatar_key as "authorAvatarUrl",${equippedHatImage} as hat_image_id,to_char(s.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
      votes.positive,votes.negative,votes.vote,coalesce(s.author_id=$5,false) as mine
      from codenames_suggestions s left join users u on u.id=s.author_id
      cross join lateral (select count(*) filter (where vote=1)::int as positive,count(*) filter (where vote=-1)::int as negative,
        coalesce(max(vote) filter (where user_id=$5),0) as vote from codenames_votes where suggestion_id=s.id) votes
      where (s.status<>'moderated' or $2::boolean or s.author_id=$5) and ($6='0' or s.author_id=$5) and strpos(s.normalized,$1)>0 and ($7='all' or s.status=$7)
      order by s.created_at desc,s.id desc limit $3 offset $4`, [...args, actor, query.mine, query.status ?? "all"]),
    settings(pool),
    pool.query(`select
      (select count(*)::int from codenames_words where (active or $2::boolean) and strpos(normalized,$1)>0
        and ($4='all' or ($4='active' and active) or ($4='inactive' and not active))) as words,
      count(*)::int as suggestions,
      count(*) filter (where author_id=$3)::int as mine
      from codenames_suggestions where (status<>'moderated' or $2::boolean or author_id=$3)
        and strpos(normalized,$1)>0 and ($4='all' or status=$4)`, [key, admin, actor, query.status ?? "all"]),
  ]);
  return wordBankPageSchema.parse({
    words: words.rows.slice(0, pageSize), suggestions: suggestions.rows.slice(0, pageSize).map(({ hat_image_id, ...row }) => ({ ...row, authorAvatarUrl: avatarUrl(row.authorAvatarUrl), ...equippedHat(hat_image_id) })),
    totals: totals.rows[0], more: words.rows.length > pageSize, moreSuggestions: suggestions.rows.length > pageSize, settings: config,
  });
}

async function available(client: PoolClient) {
  const { rows } = await client.query("select id from games where module_id='codenames' and enabled and deleted_at is null for share");
  if (!rows.length) throw new MatchError("NOT_FOUND", 404, "Jogo indisponível.");
}
async function suggestion(client: PoolClient, id: string) {
  return (await client.query<Suggestion>("select * from codenames_suggestions where id=$1", [id])).rows[0];
}
async function settle(client: PoolClient, item: Suggestion, status: "approved" | "rejected" | "moderated") {
  if (status === "approved") {
    if (item.kind === "remove") {
      await client.query("update codenames_words set active=false where id=$1", [item.word_id]);
    } else {
      await client.query(`insert into codenames_words(word,normalized) values($1,$2)
        on conflict (normalized) do update set active=true,word=excluded.word where not codenames_words.active`, [item.word, item.normalized]);
    }
  }
  await client.query("update codenames_suggestions set status=$2 where id=$1", [item.id, status]);
}

async function eligibleSuggestions(client: PoolClient, config: Settings, id: string | null) {
  return (await client.query<Suggestion>(`select s.* from codenames_suggestions s
    join lateral (select count(*) as total,count(*) filter (where vote=1) as positive
      from codenames_votes where suggestion_id=s.id) v on v.total >= $1::integer and v.positive*100 >= v.total*$2::integer
    where s.status='pending' and ($3::uuid is null or s.id=$3) order by s.created_at,s.id`,
  [config.minimumVotes, config.approvalPercent, id])).rows;
}

export function submitWordSuggestion(pool: Pool, actor: string, session: string, input: z.infer<typeof wordSuggestionInputSchema>) {
  return matchTransaction(pool, actor, session, async client => {
    await available(client);
    await settings(client, true);
    let word: string;
    let wordId: string | null = null;
    if (input.kind === "add") {
      word = input.word;
      const existing = await client.query("select 1 from codenames_words where normalized=$1 and active", [normalizeWord(word)]);
      if (existing.rows.length) throw new MatchError("WORD_EXISTS", 409, "Essa palavra já está aprovada.");
    } else {
      const { rows: [current] } = await client.query<{ word: string; id: string }>("select word,id from codenames_words where id=$1 and active", [input.wordId]);
      if (!current) throw new MatchError("NOT_FOUND", 404, "Palavra indisponível.");
      word = current.word;
      wordId = current.id;
    }
    // The settings lock also serializes this history check with submissions and moderation.
    const previous = await client.query("select 1 from codenames_suggestions where normalized=$1 and kind=$2 limit 1", [normalizeWord(word), input.kind]);
    if (previous.rows.length) throw new MatchError("SUGGESTION_EXISTS", 409, "Já existe uma sugestão para essa palavra, inclusive no histórico.");
    const result = await client.query(`insert into codenames_suggestions(author_id,word_id,word,normalized,kind) values($1,$2,$3,$4,$5)
      on conflict (normalized) where status='pending' do nothing returning id`, [actor, wordId, word, normalizeWord(word), input.kind]);
    if (!result.rows.length) throw new MatchError("SUGGESTION_EXISTS", 409, "Já existe uma sugestão para essa palavra, inclusive no histórico.");
    return { ok: true as const };
  });
}

export function voteOnWord(pool: Pool, actor: string, session: string, id: string, vote: z.infer<typeof wordVoteSchema>) {
  return matchTransaction(pool, actor, session, async client => {
    await available(client);
    const config = await settings(client, true);
    const item = await suggestion(client, id);
    if (!item || item.status === "moderated") throw new MatchError("NOT_FOUND", 404, "Sugestão indisponível.");
    if (item.status !== "pending") throw new MatchError("VOTE_CLOSED", 409, "A votação desta palavra terminou.");
    if (vote === 0) await client.query("delete from codenames_votes where suggestion_id=$1 and user_id=$2", [id, actor]);
    else await client.query(`insert into codenames_votes(suggestion_id,user_id,vote) values($1,$2,$3)
      on conflict (suggestion_id,user_id) do update set vote=excluded.vote`, [id, actor, vote]);
    const [approved] = await eligibleSuggestions(client, config, id);
    if (approved) await settle(client, approved, "approved");
    return { ok: true as const };
  });
}

export async function readWordVotes(pool: Pool, id: string) {
  const { rows } = await pool.query(`select u.username,v.vote from codenames_votes v join users u on u.id=v.user_id
    where v.suggestion_id=$1 order by u.username`, [id]);
  return wordVoteListSchema.parse(rows);
}

export function manageWordBank(pool: Pool, actor: string, session: string, input: z.infer<typeof wordAdminInputSchema>) {
  return adminTransaction(pool, actor, session, null, async client => {
    await settings(client, true);
    const { rows: [game] } = await client.query<{ id: string }>("select id from games where module_id='codenames' and deleted_at is null");
    if (!game) throw new ManagementError(404, "NOT_FOUND", "Jogo indisponível.");
    switch (input.type) {
      case "import": {
        const words = new Map(input.words.map(word => [normalizeWord(word), word]));
        await client.query(`insert into codenames_words(word,normalized)
          select word,key from unnest($1::text[],$2::text[]) as items(word,key)
          on conflict (normalized) do update set word=excluded.word,active=true where not codenames_words.active`,
        [[...words.values()], [...words.keys()]]);
        await client.query("update codenames_suggestions set status='approved' where status='pending' and kind='add' and normalized=any($1::text[])", [[...words.keys()]]);
        break;
      }
      case "edit": {
        const before = (await client.query<{ normalized: string; word: string }>("select normalized,word from codenames_words where id=$1", [input.id])).rows[0];
        if (!before) throw new ManagementError(404, "NOT_FOUND", "Palavra não encontrada.");
        const normalized = normalizeWord(input.word);
        const collision = await client.query("select 1 from codenames_words where normalized=$1 and id<>$2", [normalized, input.id]);
        if (collision.rows.length) throw new ManagementError(409, "WORD_EXISTS", "Essa palavra já existe no banco.");
        await client.query("update codenames_words set word=$2,normalized=$3,active=$4 where id=$1", [input.id, input.word, normalized, input.active]);
        if (!input.active) await client.query("update codenames_suggestions set status='approved' where status='pending' and kind='remove' and word_id=$1", [input.id]);
        else if (before.normalized !== normalized)
          await client.query("update codenames_suggestions set status='rejected' where status='pending' and kind='remove' and word_id=$1", [input.id]);
        if (input.active) await client.query("update codenames_suggestions set status='approved' where status='pending' and kind='add' and normalized=$1", [normalized]);
        break;
      }
      case "moderate": {
        const item = await suggestion(client, input.id);
        if (!item) throw new ManagementError(404, "NOT_FOUND", "Sugestão não encontrada.");
        if (item.status !== "pending" && input.status !== "moderated") throw new ManagementError(409, "VOTE_CLOSED", "Essa sugestão já foi decidida.");
        await settle(client, item, input.status);
        break;
      }
      case "settings":
        await client.query("update codenames_settings set minimum_votes=$1,approval_percent=$2 where id=1", [input.settings.minimumVotes, input.settings.approvalPercent]);
        for (const item of await eligibleSuggestions(client, input.settings, null)) await settle(client, item, "approved");
        break;
    }
    await audit(client, actor, game.id, `codenames.words.${input.type}`, "Banco comunitário de palavras", input);
    return { ok: true as const };
  });
}
