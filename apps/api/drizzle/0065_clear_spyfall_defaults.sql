-- Retire the original seed without touching manually registered locations.
DELETE FROM spyfall_locations
WHERE id BETWEEN '00000000-0000-4000-8000-000000000001'::uuid AND '00000000-0000-4000-8000-00000000001e'::uuid;
--> statement-breakpoint
UPDATE spyfall_locations SET image_url = NULL, version = version + 1
WHERE image_url LIKE '/games/spyfall/%';
