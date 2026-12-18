CREATE TABLE "shop_equipped_hats" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shop_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"image_id" uuid NOT NULL,
	"price" bigint NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "shop_item_name_check" CHECK (length(trim("shop_items"."name")) between 1 and 100),
	CONSTRAINT "shop_item_category_check" CHECK ("shop_items"."category" = 'hat'),
	CONSTRAINT "shop_item_price_check" CHECK ("shop_items"."price" between 1 and 9007199254740991),
	CONSTRAINT "shop_item_version_check" CHECK ("shop_items"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "shop_purchases" (
	"account_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"item_name" text NOT NULL,
	"price" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_purchases_account_id_item_id_pk" PRIMARY KEY("account_id","item_id"),
	CONSTRAINT "shop_purchases_operation_id_unique" UNIQUE("operation_id"),
	CONSTRAINT "shop_purchase_price_check" CHECK ("shop_purchases"."price" between 1 and 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "shop_equipped_hats" ADD CONSTRAINT "shop_equipped_hat_owned_fk" FOREIGN KEY ("account_id","item_id") REFERENCES "public"."shop_purchases"("account_id","item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_items" ADD CONSTRAINT "shop_items_image_id_media_assets_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_purchases" ADD CONSTRAINT "shop_purchases_account_id_wallet_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_purchases" ADD CONSTRAINT "shop_purchases_item_id_shop_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."shop_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_purchases" ADD CONSTRAINT "shop_purchases_operation_id_wallet_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."wallet_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shop_items_image_idx" ON "shop_items" USING btree ("image_id");
--> statement-breakpoint
CREATE FUNCTION protect_shop_media_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state <> 'ready' AND EXISTS (SELECT 1 FROM shop_items WHERE image_id = OLD.id) THEN
    RAISE EXCEPTION 'Shop item references this image' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER shop_media_state_guard BEFORE UPDATE OF state ON media_assets
FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state)
EXECUTE FUNCTION protect_shop_media_state();
