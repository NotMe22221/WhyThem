ALTER TABLE "magic_links" ADD COLUMN "payload" jsonb;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "share_token" text;--> statement-breakpoint
-- Guarded so a pre-existing duplicate re-run can never block the migration (and with it the whole database).
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "reports" WHERE "source" = 'rerun' AND "parent_report_id" IS NOT NULL GROUP BY "parent_report_id" HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "reports_one_rerun" ON "reports" USING btree ("parent_report_id") WHERE "reports"."source" = 'rerun';
  END IF;
END $$;
