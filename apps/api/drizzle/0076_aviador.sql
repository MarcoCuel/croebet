CREATE TABLE "aviador_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"stake" integer NOT NULL,
	"auto_target" integer,
	"crash" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"settled_at" timestamp with time zone,
	"cashout" integer,
	"payout" integer,
	"bet_operation_id" uuid NOT NULL,
	"payout_operation_id" uuid,
	CONSTRAINT "aviador_rounds_bet_operation_id_unique" UNIQUE("bet_operation_id"),
	CONSTRAINT "aviador_rounds_payout_operation_id_unique" UNIQUE("payout_operation_id"),
	CONSTRAINT "aviador_round_values" CHECK ("aviador_rounds"."stake" between 1 and 1000 and "aviador_rounds"."crash" between 100 and 10000 and ("aviador_rounds"."auto_target" is null or "aviador_rounds"."auto_target" between 101 and 10000)),
	CONSTRAINT "aviador_round_payout" CHECK (("aviador_rounds"."cashout" is null and "aviador_rounds"."payout" is null and "aviador_rounds"."payout_operation_id" is null) or ("aviador_rounds"."settled_at" is not null and "aviador_rounds"."cashout" is not null and "aviador_rounds"."payout" is not null and "aviador_rounds"."payout_operation_id" is not null and "aviador_rounds"."cashout" between 101 and "aviador_rounds"."crash" and "aviador_rounds"."payout" > 0))
);
--> statement-breakpoint
CREATE TABLE "aviador_unlocks" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "aviador_rounds" ADD CONSTRAINT "aviador_rounds_account_id_wallet_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviador_rounds" ADD CONSTRAINT "aviador_rounds_bet_operation_id_wallet_operations_id_fk" FOREIGN KEY ("bet_operation_id") REFERENCES "public"."wallet_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviador_rounds" ADD CONSTRAINT "aviador_rounds_payout_operation_id_wallet_operations_id_fk" FOREIGN KEY ("payout_operation_id") REFERENCES "public"."wallet_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aviador_unlocks" ADD CONSTRAINT "aviador_unlocks_account_id_wallet_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aviador_round_request" ON "aviador_rounds" USING btree ("account_id","request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "aviador_round_active" ON "aviador_rounds" USING btree ("account_id") WHERE "aviador_rounds"."settled_at" is null;--> statement-breakpoint
CREATE INDEX "aviador_round_history" ON "aviador_rounds" USING btree ("account_id","started_at");