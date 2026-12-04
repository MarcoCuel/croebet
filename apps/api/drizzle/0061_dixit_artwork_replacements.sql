CREATE TABLE "dixit_artwork_replacements" (
	"previous_id" uuid PRIMARY KEY NOT NULL,
	"media_id" uuid NOT NULL,
	CONSTRAINT "dixit_artwork_replacement_distinct" CHECK ("dixit_artwork_replacements"."previous_id" <> "dixit_artwork_replacements"."media_id")
);
--> statement-breakpoint
ALTER TABLE "dixit_artwork_replacements" ADD CONSTRAINT "dixit_artwork_replacements_previous_id_media_assets_id_fk" FOREIGN KEY ("previous_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dixit_artwork_replacements" ADD CONSTRAINT "dixit_artwork_replacements_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dixit_artwork_replacement_target" ON "dixit_artwork_replacements" USING btree ("media_id");