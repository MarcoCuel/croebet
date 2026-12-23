ALTER TABLE "shop_items" ADD COLUMN "promotion_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shop_items" ADD COLUMN "promotion_type" text;--> statement-breakpoint
ALTER TABLE "shop_items" ADD COLUMN "promotion_amount" bigint;--> statement-breakpoint
ALTER TABLE "shop_items" ADD COLUMN "promotion_starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shop_items" ADD COLUMN "promotion_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shop_purchases" ADD COLUMN "original_price" bigint;--> statement-breakpoint
ALTER TABLE "shop_items" ADD CONSTRAINT "shop_item_promotion_check" CHECK ((
    ("shop_items"."promotion_type" is null and "shop_items"."promotion_amount" is null and not "shop_items"."promotion_enabled" and "shop_items"."promotion_starts_at" is null and "shop_items"."promotion_ends_at" is null)
    or ("shop_items"."promotion_type" is not null and "shop_items"."promotion_amount" is not null and "shop_items"."promotion_amount" > 0 and (
      ("shop_items"."promotion_type" = 'percent' and "shop_items"."promotion_amount" < 100 and "shop_items"."price"::numeric * "shop_items"."promotion_amount" >= 100)
      or ("shop_items"."promotion_type" = 'fixed' and "shop_items"."promotion_amount" < "shop_items"."price")
    ) and ("shop_items"."promotion_starts_at" is null or "shop_items"."promotion_ends_at" is null or "shop_items"."promotion_starts_at" < "shop_items"."promotion_ends_at"))
  ));--> statement-breakpoint
ALTER TABLE "shop_purchases" ADD CONSTRAINT "shop_purchase_original_price_check" CHECK ("shop_purchases"."original_price" is null or "shop_purchases"."original_price" between "shop_purchases"."price" and 9007199254740991);