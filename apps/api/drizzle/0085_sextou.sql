-- Bind a compatible placeholder in place, or register the game disabled until the release is reviewed.
UPDATE games AS placeholder
SET module_id = 'sextou', version = version + 1
WHERE placeholder.slug = 'sextou'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id = 'sextou')
  AND NOT EXISTS (SELECT 1 FROM game_matches history WHERE history.game_id = placeholder.id);
--> statement-breakpoint
INSERT INTO games (slug, module_id, name, description, enabled, version, fallback_duration_minutes)
VALUES ('sextou', 'sextou', 'Sextou', 'Todo mundo joga uma carta ao mesmo tempo. Quem coloca a sexta na mesa paga a conta.', false, 1, 15)
ON CONFLICT DO NOTHING;
