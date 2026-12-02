-- Serialize the repair with lifecycle commands and protect against direct writes.
SELECT pg_advisory_xact_lock(47851234);
--> statement-breakpoint
LOCK TABLE game_matches IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE FUNCTION notify_lobby_closed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  recipient uuid;
BEGIN
  FOR recipient IN
    SELECT user_id FROM game_match_players WHERE match_id = NEW.id AND user_id IS NOT NULL
    UNION SELECT OLD.owner_id
  LOOP
    PERFORM pg_notify('croebet_matches', jsonb_build_object(
      'kind', 'lobby-closed', 'code', NEW.code, 'userId', recipient, 'reason', NEW.lobby_closed_reason
    )::text);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER notify_lobby_closed AFTER UPDATE OF status ON game_matches
FOR EACH ROW WHEN (OLD.status = 'lobby' AND NEW.status = 'abandoned'
  AND NEW.lobby_closed_reason IN ('host-closed', 'no-eligible-host', 'duplicate-owner'))
EXECUTE FUNCTION notify_lobby_closed();
--> statement-breakpoint
-- Keep the oldest available lobby for each owner and game. Repair only the
-- extra open lobbies, preserving codes, membership, commands and match history.
DO $$
DECLARE
  room record;
  next_owner uuid;
BEGIN
  FOR room IN
    SELECT * FROM (
      SELECT id, game_slug, development, created_at, owner_id,
        NOT development AND lobby_expires_at <= transaction_timestamp() AS expired,
        row_number() OVER (PARTITION BY owner_id, game_slug
          ORDER BY NOT development AND lobby_expires_at <= transaction_timestamp(), created_at, id) AS position
      FROM game_matches WHERE status = 'lobby'
    ) open_lobbies WHERE position > 1
    ORDER BY game_slug, created_at, id
  LOOP
    SELECT p.user_id INTO next_owner
    FROM game_match_players p JOIN users u ON u.id = p.user_id AND u.status = 'active'
    WHERE p.match_id = room.id AND p.kind = 'user' AND p.controller_id = p.user_id
      AND NOT room.expired AND (NOT room.development OR u.role = 'admin')
      AND NOT EXISTS (SELECT 1 FROM game_matches owned WHERE owned.owner_id = p.user_id
        AND owned.game_slug = room.game_slug AND owned.status = 'lobby')
    ORDER BY p.joined_at, p.seat LIMIT 1;

    IF next_owner IS NULL THEN
      UPDATE game_matches SET status = 'abandoned', lobby_closed_reason = 'duplicate-owner',
        version = version + 1, updated_at = clock_timestamp() WHERE id = room.id;
      DELETE FROM game_match_invitations WHERE match_id = room.id;
      DELETE FROM match_presence WHERE match_id = room.id;
    ELSE
      UPDATE game_matches SET owner_id = next_owner, version = version + 1,
        updated_at = clock_timestamp() WHERE id = room.id;
    END IF;
  END LOOP;
END;
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX "match_open_lobby_owner_game" ON "game_matches" USING btree ("owner_id","game_slug") WHERE "game_matches"."status" = 'lobby';
