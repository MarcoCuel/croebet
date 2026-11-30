-- Bind compatible placeholders in place, preserving catalog identity and content.
UPDATE games AS placeholder
SET module_id = placeholder.slug, version = version + 1
WHERE placeholder.slug IN ('coup', 'dixit', 'secret-hitler')
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id = placeholder.slug)
  AND NOT EXISTS (
    SELECT 1 FROM game_matches history
    WHERE history.game_id = placeholder.id AND history.game_slug <> placeholder.slug
  );
--> statement-breakpoint
INSERT INTO games (slug, module_id, name, description, enabled, version, fallback_duration_minutes)
VALUES
  ('coup', 'coup', 'Coup', 'Blefe e desafie para conservar a última influência da corte.', true, 1, 15),
  ('dixit', 'dixit', 'Dixit', 'Conte uma história com imagens e descubra a escolha do narrador.', true, 1, 30),
  ('secret-hitler', 'secret-hitler', 'Secret Hitler', 'Forme governos e descubra as lealdades do parlamento.', true, 1, 40)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Refresh only the description and duration seeded for the old Spyfall.
UPDATE games
SET description = 'Faça perguntas sobre o local secreto e descubra quem é o espião.',
    fallback_duration_minutes = CASE WHEN fallback_duration_minutes = 4 THEN 40 ELSE fallback_duration_minutes END,
    version = version + 1
WHERE module_id = 'spyfall' AND deleted_at IS NULL
  AND description = 'Envie sinais, identifique os infiltrados e vote para proteger a estação.';
