ALTER TABLE game_matches ADD COLUMN casual boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE game_matches ADD CONSTRAINT casual_economy CHECK (NOT casual OR (NOT development AND NOT beta AND entry_amount=0));
--> statement-breakpoint
ALTER TABLE game_match_archives ADD COLUMN casual boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE game_match_archives ADD CONSTRAINT casual_archive_stats CHECK (NOT casual OR NOT valid_for_stats);
--> statement-breakpoint
ALTER TABLE game_match_players ADD COLUMN bot_difficulty text;
--> statement-breakpoint
ALTER TABLE game_match_players ADD CONSTRAINT match_bot_difficulty CHECK (bot_difficulty IS NULL OR (kind='bot' AND bot_difficulty IN ('easy','medium','hard')));
--> statement-breakpoint
DROP INDEX match_open_lobby_owner_game;
--> statement-breakpoint
CREATE UNIQUE INDEX match_open_lobby_owner_game ON game_matches(owner_id,game_slug,casual) WHERE status='lobby' AND NOT development;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION protect_match_execution_mode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.development<>OLD.development OR NEW.beta<>OLD.beta OR NEW.casual<>OLD.casual OR NEW.game_slug<>OLD.game_slug THEN
    RAISE EXCEPTION 'Match execution mode is immutable';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION reject_test_stakes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM game_matches WHERE id=NEW.match_id AND (development OR beta OR casual)) THEN
    RAISE EXCEPTION 'Non-official matches cannot move currency';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION archive_game_match() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  latest_state jsonb;
BEGIN
  IF NEW.development OR NEW.status = 'lobby' THEN RETURN NEW; END IF;
  SELECT event->'state' INTO latest_state FROM game_match_events
    WHERE match_id=NEW.id ORDER BY version DESC LIMIT 1;
  IF latest_state IS NULL THEN RETURN NEW; END IF;
  INSERT INTO game_match_archives(id,game_id,code,rules_version,status,options,participants,state,started_at,ended_at,beta,casual,valid_for_stats)
    VALUES(NEW.id,NEW.game_id,NEW.code,NEW.rules_version,NEW.status,NEW.options,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('seat',p.seat,'userId',p.user_id,'name',p.name) ORDER BY p.seat)
        FROM game_match_players p WHERE p.match_id=NEW.id),'[]'::jsonb),
      latest_state,clock_timestamp(),CASE WHEN NEW.status IN ('finished','abandoned') THEN NEW.updated_at END,NEW.beta,NEW.casual,NOT (NEW.beta OR NEW.casual))
    ON CONFLICT(id) DO UPDATE SET status=EXCLUDED.status,state=EXCLUDED.state,
      ended_at=COALESCE(game_match_archives.ended_at,EXCLUDED.ended_at),
      participants=CASE WHEN NEW.beta AND NEW.continuous_room_id IS NOT NULL THEN
        (SELECT jsonb_agg(person ORDER BY (person->>'seat')::int)
          FROM (SELECT DISTINCT ON (entry->>'seat') entry AS person
            FROM jsonb_array_elements(game_match_archives.participants || EXCLUDED.participants)
              WITH ORDINALITY AS participants(entry,position)
            ORDER BY entry->>'seat',position DESC) AS latest_participants)
        ELSE game_match_archives.participants END
      WHERE game_match_archives.status='playing';
  INSERT INTO game_match_archive_frames(match_id,version,event)
    SELECT match_id,version,event FROM game_match_events
      WHERE match_id=NEW.id AND version>COALESCE((SELECT max(version) FROM game_match_archive_frames WHERE match_id=NEW.id),0)
    ON CONFLICT(match_id,version) DO NOTHING;
  RETURN NEW;
END $$;
