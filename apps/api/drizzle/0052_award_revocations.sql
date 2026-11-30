CREATE TABLE "achievement_revocations" (
	"achievement_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "achievement_revocations_achievement_id_user_id_pk" PRIMARY KEY("achievement_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "emblem_grants" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "achievement_revocations" ADD CONSTRAINT "achievement_revocations_achievement_id_achievement_definitions_id_fk" FOREIGN KEY ("achievement_id") REFERENCES "public"."achievement_definitions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievement_revocations" ADD CONSTRAINT "achievement_revocations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "achievement_revocations_user" ON "achievement_revocations" USING btree ("user_id");