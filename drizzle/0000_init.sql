CREATE TABLE "agencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid,
	"agency_name" text,
	"domain" text,
	"logo_url" text,
	"primary_color" text,
	"contact_email" text,
	"booking_url" text,
	"show_powered_by" boolean DEFAULT false NOT NULL,
	"credits_snapshot" integer DEFAULT 0 NOT NULL,
	"credits_pro" integer DEFAULT 0 NOT NULL,
	"credits_teaser" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"domain" text NOT NULL,
	"name" text,
	"profile" jsonb,
	"context_brand" jsonb,
	"site_analysis" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brands_domain_unique" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "cost_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid,
	"order_id" uuid,
	"provider" text NOT NULL,
	"operation" text NOT NULL,
	"units" numeric(14, 4),
	"cost_usd" numeric(12, 6) NOT NULL,
	"category" text DEFAULT 'direct_product' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"stripe_customer_id" text,
	"source" text,
	"utm" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "engine_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"prompt_id" uuid NOT NULL,
	"engine" text NOT NULL,
	"run" integer NOT NULL,
	"ok" boolean NOT NULL,
	"no_result" boolean DEFAULT false NOT NULL,
	"answer_text" text,
	"citations" jsonb,
	"model" text,
	"collected_via" text,
	"latency_ms" integer,
	"cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"error" text,
	"extraction" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"report_id" uuid,
	"props" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "magic_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid,
	"agency_id" uuid,
	"report_id" uuid,
	"tier" text NOT NULL,
	"addons" jsonb DEFAULT '[]'::jsonb,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"stripe_charge_id" text,
	"stripe_fee_cents" integer,
	"net_cents" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"livemode" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp with time zone,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prompts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"text" text NOT NULL,
	"intent" text NOT NULL,
	"position" integer NOT NULL,
	"user_edited" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prospects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"domain" text NOT NULL,
	"company_name" text,
	"contact_name" text,
	"contact_email" text,
	"segment" text,
	"source" text,
	"teaser_report_id" uuid,
	"status" text DEFAULT 'new' NOT NULL,
	"personalization" jsonb,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"access_token" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"progress" jsonb,
	"domain" text NOT NULL,
	"brand_id" uuid,
	"email" text,
	"source" text,
	"order_id" uuid,
	"agency_id" uuid,
	"parent_report_id" uuid,
	"white_label" jsonb,
	"config" jsonb,
	"competitors" jsonb,
	"demo" boolean DEFAULT false NOT NULL,
	"score" integer,
	"metrics" jsonb,
	"recommendations" jsonb,
	"fixkit" jsonb,
	"tech_audit" jsonb,
	"summary" jsonb,
	"error" text,
	"cost_usd" numeric(12, 6) DEFAULT '0' NOT NULL,
	"locked_until" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agencies" ADD CONSTRAINT "agencies_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cost_ledger_created_idx" ON "cost_ledger" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "engine_runs_unique" ON "engine_runs" USING btree ("report_id","prompt_id","engine","run");--> statement-breakpoint
CREATE INDEX "engine_runs_report_idx" ON "engine_runs" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "events_name_idx" ON "events" USING btree ("name","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_session_idx" ON "orders" USING btree ("stripe_checkout_session_id");--> statement-breakpoint
CREATE INDEX "prompts_report_idx" ON "prompts" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "reports_domain_idx" ON "reports" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" USING btree ("status");