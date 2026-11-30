ALTER TABLE "achievement_levels" ADD COLUMN "icon" text;
--> statement-breakpoint
UPDATE "achievement_definitions" AS definition
SET "image_url" = legacy."image_url", "version" = definition."version" + 1
FROM (
  SELECT DISTINCT ON ("achievement_id") "achievement_id", "image_url"
  FROM "achievement_levels"
  WHERE "image_url" <> ''
  ORDER BY "achievement_id", "target"
) AS legacy
WHERE definition."id" = legacy."achievement_id" AND definition."image_url" = '';
