CREATE TABLE "emblem_grants" (
	"emblem_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid,
	"earned_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "emblem_grants_emblem_id_user_id_pk" PRIMARY KEY("emblem_id","user_id"),
	CONSTRAINT "emblem_grant_source" CHECK ("emblem_grants"."source" in ('manual','coupon','couponHistory','presence'))
);
--> statement-breakpoint
CREATE TABLE "emblem_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"showcase" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"seen_at" timestamp with time zone,
	"reconciled_at" timestamp with time zone,
	CONSTRAINT "emblem_showcase_size" CHECK (cardinality("emblem_preferences"."showcase") <= 5)
);
--> statement-breakpoint
CREATE TABLE "emblems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"image_url" text DEFAULT '' NOT NULL,
	"icon" text NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"coupon_id" uuid,
	"future_redemptions" boolean DEFAULT false NOT NULL,
	"presence_starts_at" timestamp with time zone,
	"presence_ends_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "emblem_coupon_rule" CHECK (not "emblems"."future_redemptions" or "emblems"."coupon_id" is not null),
	CONSTRAINT "emblem_presence_window" CHECK (("emblems"."presence_starts_at" is null and "emblems"."presence_ends_at" is null)
    or ("emblems"."presence_starts_at" is not null and "emblems"."presence_ends_at" > "emblems"."presence_starts_at" and "emblems"."presence_ends_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "member_access_days" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "member_access_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "achievement_definitions" DROP CONSTRAINT "achievement_metric_valid";--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD COLUMN "game_id" uuid;--> statement-breakpoint
ALTER TABLE "emblem_grants" ADD CONSTRAINT "emblem_grants_emblem_id_emblems_id_fk" FOREIGN KEY ("emblem_id") REFERENCES "public"."emblems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emblem_grants" ADD CONSTRAINT "emblem_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emblem_preferences" ADD CONSTRAINT "emblem_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emblems" ADD CONSTRAINT "emblems_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_access_days" ADD CONSTRAINT "member_access_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "emblem_grants_user" ON "emblem_grants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "emblems_coupon" ON "emblems" USING btree ("coupon_id");--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD CONSTRAINT "achievement_definitions_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD CONSTRAINT "achievement_game_scope" CHECK ("achievement_definitions"."game_id" is null or "achievement_definitions"."metric" in ('games','wins','defeats'));--> statement-breakpoint
ALTER TABLE "achievement_definitions" ADD CONSTRAINT "achievement_metric_valid" CHECK ("achievement_definitions"."metric" in ('games','wins','defeats','accessDays','accessStreak','dailyDays','dailyStreak','coupons','losingGames'));