ALTER TABLE "game_match_players" DROP CONSTRAINT "match_identity_round_nonnegative";--> statement-breakpoint
ALTER TABLE "game_match_players" ADD COLUMN "local_session_hash" text;--> statement-breakpoint
ALTER TABLE "game_match_players" DROP COLUMN "identity_round";
--> statement-breakpoint
-- Retire obsolete development tables while retaining their snapshots and archives.
UPDATE game_matches
SET status = 'abandoned', version = version + 1, updated_at = clock_timestamp()
WHERE game_slug = 'spyfall' AND development AND rules_version < 5
  AND status IN ('lobby', 'playing');
