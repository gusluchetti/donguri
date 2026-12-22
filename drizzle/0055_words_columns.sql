ALTER TABLE "entries" ADD COLUMN "marks" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "type" text;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "format" text;