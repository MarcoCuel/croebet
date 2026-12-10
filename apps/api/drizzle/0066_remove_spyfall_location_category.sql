ALTER TABLE "spyfall_locations" DROP CONSTRAINT "spyfall_location_fields";--> statement-breakpoint
ALTER TABLE "spyfall_locations" DROP COLUMN "category";--> statement-breakpoint
ALTER TABLE "spyfall_locations" ADD CONSTRAINT "spyfall_location_fields" CHECK (char_length(btrim("spyfall_locations"."name")) between 1 and 80 and
    cardinality("spyfall_locations"."identities") between 1 and 24 and "spyfall_locations"."version">0);