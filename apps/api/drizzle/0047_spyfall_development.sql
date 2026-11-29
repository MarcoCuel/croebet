INSERT INTO games (slug, module_id, name, description, enabled, version, fallback_duration_minutes)
VALUES ('spyfall', 'spyfall', 'Spyfall', 'Envie sinais, identifique os infiltrados e vote para proteger a estação.', true, 1, 4)
ON CONFLICT DO NOTHING;
