-- Attach a pre-existing placeholder without replacing its catalog identity,
-- presentation, publication status or historical records.
UPDATE games AS placeholder
SET module_id = 'spyfall', version = version + 1
WHERE placeholder.slug = 'spyfall'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games AS registered WHERE registered.module_id = 'spyfall')
  AND NOT EXISTS (
    SELECT 1 FROM game_matches AS historical
    WHERE historical.game_id = placeholder.id AND historical.game_slug <> 'spyfall'
  );
--> statement-breakpoint
INSERT INTO games(slug,module_id,name,description,enabled,image_url)
VALUES ('spyfall','spyfall','Spyfall','Faça perguntas, desconfie das respostas e descubra quem está blefando antes que o local seja revelado.',true,'/games/spyfall/cover.png')
ON CONFLICT DO NOTHING;
