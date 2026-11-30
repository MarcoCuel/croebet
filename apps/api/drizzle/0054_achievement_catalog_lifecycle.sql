DROP INDEX "achievement_level_target_unique";--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD COLUMN "has_grants" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "achievement_levels" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "emblems" ADD COLUMN "has_grants" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "achievement_level_target_unique" ON "achievement_levels" USING btree ("achievement_id","target") WHERE "achievement_levels"."retired_at" is null;
--> statement-breakpoint
UPDATE achievement_definitions d SET has_grants = true
WHERE EXISTS (SELECT 1 FROM achievement_levels l JOIN achievement_unlocks u ON u.level_id = l.id WHERE l.achievement_id = d.id)
   OR EXISTS (SELECT 1 FROM achievement_revocations r WHERE r.achievement_id = d.id)
   OR EXISTS (SELECT 1 FROM admin_audit a WHERE a.target_id = d.id AND a.action = 'achievement.revoked');
--> statement-breakpoint
UPDATE emblems e SET has_grants = true
WHERE EXISTS (SELECT 1 FROM emblem_grants g WHERE g.emblem_id = e.id)
   OR EXISTS (SELECT 1 FROM admin_audit a WHERE a.target_id = e.id AND a.action = 'emblem.revoked');
--> statement-breakpoint
CREATE FUNCTION remember_achievement_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE achievement_definitions d SET has_grants = true
  FROM achievement_levels l WHERE l.id = NEW.level_id AND d.id = l.achievement_id AND NOT d.has_grants;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER remember_achievement_grant AFTER INSERT ON achievement_unlocks
FOR EACH ROW EXECUTE FUNCTION remember_achievement_grant();
--> statement-breakpoint
CREATE FUNCTION remember_emblem_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE emblems SET has_grants = true WHERE id = NEW.emblem_id AND NOT has_grants;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER remember_emblem_grant AFTER INSERT ON emblem_grants
FOR EACH ROW EXECUTE FUNCTION remember_emblem_grant();
