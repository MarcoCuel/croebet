UPDATE games AS placeholder
SET module_id = 'hexisland', version = placeholder.version + 1
WHERE placeholder.slug = 'hexisland'
  AND placeholder.deleted_at IS NULL
  AND placeholder.module_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  AND NOT EXISTS (SELECT 1 FROM games registered WHERE registered.module_id = 'hexisland')
  AND NOT EXISTS (
    SELECT 1 FROM game_matches history
    WHERE history.game_id = placeholder.id AND history.game_slug <> 'hexisland'
  );
