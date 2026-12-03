ALTER TABLE game_match_players ADD COLUMN identity_round integer NOT NULL DEFAULT 0;
ALTER TABLE game_match_players ADD CONSTRAINT match_identity_round_nonnegative CHECK (identity_round >= 0);
