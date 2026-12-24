CREATE TABLE "referral_rewards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"referrer_customer_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"grant_after" timestamp with time zone NOT NULL,
	"redeemed_report_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referral_rewards_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "ref_code" text;--> statement-breakpoint
CREATE INDEX "referral_rewards_referrer_idx" ON "referral_rewards" USING btree ("referrer_customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "referral_rewards_redeemed_report_uq" ON "referral_rewards" USING btree ("redeemed_report_id") WHERE "referral_rewards"."redeemed_report_id" is not null;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_ref_code_unique" UNIQUE("ref_code");