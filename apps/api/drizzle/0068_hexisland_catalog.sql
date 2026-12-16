INSERT INTO games (slug, module_id, name, description, enabled)
VALUES ('hexisland', 'hexisland', 'HEXISLAND', 'Colete recursos, faça trocas e construa numa ilha hexagonal.', true)
ON CONFLICT DO NOTHING;
