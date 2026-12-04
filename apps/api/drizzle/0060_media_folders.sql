CREATE TABLE "media_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	CONSTRAINT "media_folder_name" CHECK (char_length(btrim("media_folders"."name")) between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "media_folders" ADD CONSTRAINT "media_folders_parent_id_media_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."media_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_folder_root_name" ON "media_folders" USING btree (lower("name")) WHERE "media_folders"."parent_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "media_folder_child_name" ON "media_folders" USING btree ("parent_id",lower("name")) WHERE "media_folders"."parent_id" is not null;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_folder_id_media_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."media_folders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_folder_listing" ON "media_assets" USING btree ("folder_id","state","created_at","id");