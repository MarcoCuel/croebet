ALTER TABLE "coupon_redemptions" DROP CONSTRAINT "redemption_amount";--> statement-breakpoint
ALTER TABLE "coupons" DROP CONSTRAINT "coupon_amount";--> statement-breakpoint
ALTER TABLE "wallet_accounts" DROP CONSTRAINT "wallet_balance_range";--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "redemption_amount" CHECK ("coupon_redemptions"."amount" <> 0 and "coupon_redemptions"."amount" between -9007199254740991 and 9007199254740991);--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupon_amount" CHECK ("coupons"."amount" <> 0 and "coupons"."amount" between -9007199254740991 and 9007199254740991);--> statement-breakpoint
ALTER TABLE "wallet_accounts" ADD CONSTRAINT "wallet_balance_range" CHECK ("wallet_accounts"."balance" between -9007199254740991 and 9007199254740991 and ("wallet_accounts"."kind" in ('issuance','user') or "wallet_accounts"."balance" >= 0));