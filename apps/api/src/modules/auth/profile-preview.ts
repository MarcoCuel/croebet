import { equippedHat, equippedHatImage } from "../shop/equipped-hat.ts";
import type { Pool } from "pg";
import { profilePreviewSchema } from "@croebet/shared";
import { avatarUrl } from "../avatars/storage.ts";
import { finalMatchSeats, finishedMatchForStats, humanMatchSeat } from "../matches/statistics.ts";

export async function readProfilePreview(pool: Pick<Pool, "query">, username: string) {
  const { rows: [user] } = await pool.query(`
    select u.username, u.display_name, u.avatar_key,${equippedHatImage} as hat_image_id,
      to_char(u.created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as joined_at,
      stats.matches, stats.wins,
      (select count(*)::int from achievement_unlocks unlocked
        join achievement_levels level on level.id=unlocked.level_id
        join achievement_definitions definition on definition.id=level.achievement_id
        where unlocked.user_id=u.id and definition.archived_at is null and level.retired_at is null) as achievements
    from users u
    cross join lateral (
      select count(*)::int as matches, count(*) filter (where outcome.won)::int as wins
      from game_match_archives a
      ${finalMatchSeats}
      where ${finishedMatchForStats} and ${humanMatchSeat} and person->>'userId'=u.id::text
        and a.participants @> jsonb_build_array(jsonb_build_object('userId',u.id))
    ) stats
    where lower(u.username)=$1 and u.status='active'
  `, [username.toLowerCase()]);
  if (!user) return null;
  return profilePreviewSchema.parse({
    username: user.username, displayName: user.display_name, avatarUrl: avatarUrl(user.avatar_key), ...equippedHat(user.hat_image_id),
    joinedAt: user.joined_at, matches: user.matches, wins: user.wins, achievements: user.achievements,
  });
}
