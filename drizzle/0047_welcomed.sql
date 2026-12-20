ALTER TABLE "users" ADD COLUMN "welcomed_at" timestamp;--> statement-breakpoint
-- Everyone here before the welcome existed has found their way already.
UPDATE "users" SET "welcomed_at" = coalesce("created_at", now());
