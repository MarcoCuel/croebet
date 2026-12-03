CREATE TABLE "dixit_deck_cards" (
	"version" integer NOT NULL,
	"position" integer NOT NULL,
	"media_id" uuid NOT NULL,
	"alt" text NOT NULL,
	CONSTRAINT "dixit_deck_cards_version_position_pk" PRIMARY KEY("version","position"),
	CONSTRAINT "dixit_deck_card_position_and_alt" CHECK ("dixit_deck_cards"."position" >= 0 and char_length("dixit_deck_cards"."alt") <= 240)
);
--> statement-breakpoint
CREATE TABLE "dixit_decks" (
	"version" integer PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "dixit_deck_version" CHECK ("dixit_decks"."version" >= 0 and "dixit_decks"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "dixit_deck_cards" ADD CONSTRAINT "dixit_deck_cards_version_dixit_decks_version_fk" FOREIGN KEY ("version") REFERENCES "public"."dixit_decks"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dixit_deck_cards" ADD CONSTRAINT "dixit_deck_cards_media_id_media_assets_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dixit_deck_card_once" ON "dixit_deck_cards" USING btree ("version","media_id");--> statement-breakpoint
CREATE INDEX "dixit_deck_media" ON "dixit_deck_cards" USING btree ("media_id");
INSERT INTO "dixit_decks" ("version") VALUES (0);
