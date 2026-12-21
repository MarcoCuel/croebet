ALTER TABLE "game_match_archives" ADD COLUMN "beta" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "game_matches" ADD COLUMN "beta" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "game_match_archives" ADD CONSTRAINT "beta_archive_stats" CHECK (NOT "game_match_archives"."beta" OR NOT "game_match_archives"."valid_for_stats");--> statement-breakpoint
ALTER TABLE "game_matches" ADD CONSTRAINT "beta_economy" CHECK (NOT "game_matches"."beta" OR (NOT "game_matches"."development" AND "game_matches"."entry_amount"=0));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION protect_match_execution_mode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.development<>OLD.development OR NEW.beta<>OLD.beta OR NEW.game_slug<>OLD.game_slug THEN
    RAISE EXCEPTION 'Match execution mode is immutable';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION reject_test_stakes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM game_matches WHERE id=NEW.match_id AND (development OR beta)) THEN
    RAISE EXCEPTION 'Development and Beta matches cannot move currency';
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
  INSERT INTO game_match_archives(id,game_id,code,rules_version,status,options,participants,state,started_at,ended_at,beta,valid_for_stats)
    VALUES(NEW.id,NEW.game_id,NEW.code,NEW.rules_version,NEW.status,NEW.options,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('seat',p.seat,'userId',p.user_id,'name',p.name) ORDER BY p.seat)
        FROM game_match_players p WHERE p.match_id=NEW.id),'[]'::jsonb),
      latest_state,clock_timestamp(),CASE WHEN NEW.status IN ('finished','abandoned') THEN NEW.updated_at END,NEW.beta,NOT NEW.beta)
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
