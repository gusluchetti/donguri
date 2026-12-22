ALTER TABLE "entries" ADD COLUMN "logged_at" timestamp DEFAULT now();--> statement-breakpoint
UPDATE "entries" SET "logged_at" = "updated_at";
