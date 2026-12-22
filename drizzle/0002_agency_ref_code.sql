ALTER TABLE "agencies" ADD COLUMN "ref_code" text;--> statement-breakpoint
ALTER TABLE "agencies" ADD CONSTRAINT "agencies_ref_code_unique" UNIQUE("ref_code");