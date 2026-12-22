import { equippedHat, equippedHatImage } from "../shop/equipped-hat.ts";
import type { Pool } from "pg";
import { gameDefinitions, getGameDefinition, isSpyfallRanking, rankingSchema, type RankingQuery } from "@croebet/shared";
import { avatarUrl } from "../avatars/storage.ts";
import { finalMatchSeats, finishedMatchForStats, humanMatchSeat } from "../matches/statistics.ts";

const unrankedGames = Object.keys(gameDefinitions).filter(id => getGameDefinition(id)?.ranked === false);

// One snapshot ranks every eligible account before applying pagination or selecting the viewer.
export async function readRanking(pool: Pick<Pool, "query">, query: RankingQuery, viewer: string | null = null) {
  const spyfall = isSpyfallRanking(query.category);
  const period = query.category === "richest" || spyfall ? "all" : query.period;
  const game = query.category === "richest" || spyfall ? null : query.game ?? null;
  const gameFilter = game ? "and a.game_id=(select id from games where slug=$5)" : "";
  const limit = query.limit ?? 10;
  const offset = (query.page - 1) * limit;
  const end = offset + limit;
  const params: (string | number | null | string[])[] = [period, offset, viewer, end + 1];
  if (game) params.push(game);
  const rankedGamesOnly = !spyfall && query.category !== "richest" && query.category !== "flip7s"
    ? `and not exists (select 1 from games g where g.id=a.game_id and g.module_id=any($${params.push(unrankedGames)}::text[]))`
    : "";
  const value = query.category === "spyfall-points"
    ? "sum(coalesce((a.state->'reveal'->'points'->>seat.seat_index)::int,0))"
    : `count(*) filter (where outcome.won is ${query.category === "losers" ? "false" : "true"})`;
  const result = await pool.query(`with bounds as (
    select case when $1='month' then date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' else '-infinity'::timestamptz end as since
  ), metrics as (${query.category === "richest" ? `
    select user_id::text as user_id, balance::numeric as value, 0::bigint as games
    from wallet_accounts where kind='user' and user_id is not null
  ` : query.category === "flip7s" ? `
    select person->>'userId' as user_id, count(flip.state) as value, count(distinct a.id) as games
    from game_match_archives a cross join bounds
    cross join lateral jsonb_array_elements(a.participants) person
    left join lateral (
      -- The first frame with Flip 7 credits the round once, using control at that moment.
      select distinct on (f.event->'state'->'round') f.event->'state' as state
      from game_match_archive_frames f
      where f.match_id=a.id and jsonb_typeof(f.event->'state'->'flip7')='number'
      order by f.event->'state'->'round', f.version
    ) flip on flip.state->'flip7'=person->'seat'
      and flip.state->'players'->((person->>'seat')::int)->>'kind'='human'
    where ${finishedMatchForStats} and a.ended_at>=bounds.since
      and a.game_id=(select id from games where module_id='flip7') ${gameFilter}
    group by person->>'userId'
  ` : `
    select person->>'userId' as user_id,
      ${value} as value,
      count(*) as games
    from game_match_archives a cross join bounds
    ${finalMatchSeats}
    where ${finishedMatchForStats} and ${humanMatchSeat}
      and a.ended_at>=bounds.since ${gameFilter} ${rankedGamesOnly}
      ${spyfall ? "and a.game_id in (select id from games where module_id='spyfall') and person->>'userId' is not null" : ""}
    group by person->>'userId'
  `}), ranked as (
    select u.id as "userId",u.username,u.display_name as "displayName",u.avatar_key,${equippedHatImage} as hat_image_id,
      m.value,m.games,rank() over(order by m.value desc) as position,
      row_number() over(order by m.value desc,lower(u.username),u.id) as ordering
    from metrics m join users u on u.id::text=m.user_id
    where u.status='active' and u.deletion_scheduled_at is null ${query.category === "richest" ? "" : "and m.value>0"}
  ) select * from ranked where (ordering>$2 and ordering<=$4) or "userId"=$3::uuid
    order by ordering`, params);
  const entry = (row: typeof result.rows[number]) => ({
    userId: row.userId, username: row.username, displayName: row.displayName, avatarUrl: avatarUrl(row.avatar_key), ...equippedHat(row.hat_image_id),
    position: Number(row.position), value: Number(row.value), games: Number(row.games),
  });
  return rankingSchema.parse({ category: query.category, period, page: query.page,
    items: result.rows.filter(row => Number(row.ordering)>offset && Number(row.ordering)<=end).map(entry),
    hasMore: result.rows.some(row => Number(row.ordering)===end+1),
    own: result.rows.find(row => row.userId===viewer) ? entry(result.rows.find(row => row.userId===viewer)!) : null,
  });
}
