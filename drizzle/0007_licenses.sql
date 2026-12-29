CREATE TABLE "license_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"license_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "license_redemptions_report_id_unique" UNIQUE("report_id")
);
--> statement-breakpoint
CREATE TABLE "licenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" text NOT NULL,
	"key_last4" text NOT NULL,
	"tier" text NOT NULL,
	"total" integer NOT NULL,
	"remaining" integer NOT NULL,
	"removed" integer DEFAULT 0 NOT NULL,
	"email" text,
	"order_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "licenses_key_hash_unique" UNIQUE("key_hash"),
	CONSTRAINT "licenses_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
CREATE INDEX "license_redemptions_license_idx" ON "license_redemptions" USING btree ("license_id","created_at");