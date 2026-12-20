-- Preserve an existing compatible catalog entry and its edited content.
UPDATE games AS placeholder
SET module_id = 'skull', version = placeholder.version + 1
WHERE placeholder.slug = 'skull'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id = 'skull')
  AND NOT EXISTS (SELECT 1 FROM game_matches history WHERE history.game_id = placeholder.id AND history.game_slug <> 'skull');
--> statement-breakpoint
INSERT INTO games (slug, module_id, name, description, enabled)
VALUES ('skull', 'skull', 'Skull', 'Blefe com flores e caveiras. Complete dois desafios ou seja o último sobrevivente.', true)
ON CONFLICT DO NOTHING;
