CREATE TABLE "game_playtest_interests" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "game_playtest_interests_game_id_user_id_pk" PRIMARY KEY("game_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "game_playtest_interests" ADD CONSTRAINT "game_playtest_interests_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_playtest_interests" ADD CONSTRAINT "game_playtest_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_playtest_interests_user" ON "game_playtest_interests" USING btree ("user_id");
--> statement-breakpoint
-- Bind a Spyfall catalog entry created before its game module was registered.
UPDATE games AS placeholder
SET module_id = 'spyfall', version = version + 1
WHERE placeholder.slug = 'spyfall'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games WHERE module_id = 'spyfall')
  AND NOT EXISTS (
    SELECT 1 FROM game_matches
    WHERE game_id = placeholder.id AND game_slug <> 'spyfall'
  );
