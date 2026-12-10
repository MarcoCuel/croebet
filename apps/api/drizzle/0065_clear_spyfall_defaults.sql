-- Retire the original seed without touching manually registered locations.
DELETE FROM spyfall_locations
WHERE id BETWEEN '00000000-0000-4000-8000-000000000001'::uuid AND '00000000-0000-4000-8000-00000000001e'::uuid;
--> statement-breakpoint
UPDATE spyfall_locations SET image_url = NULL, version = version + 1
WHERE image_url LIKE '/games/spyfall/%';
--> statement-breakpoint
-- Only Spyfall playtests are discarded. Delete live rows first so the archive
-- triggers finish before removing the test archives and their frames.
DELETE FROM game_matches WHERE game_slug = 'spyfall' AND development;
--> statement-breakpoint
DELETE FROM game_test_archive_frames AS frame
USING game_test_archives AS archive, games AS game
WHERE frame.match_id = archive.id AND archive.game_id = game.id AND game.module_id = 'spyfall';
--> statement-breakpoint
DELETE FROM game_test_archives AS archive
USING games AS game
WHERE archive.game_id = game.id AND game.module_id = 'spyfall';
