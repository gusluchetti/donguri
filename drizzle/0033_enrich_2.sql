ALTER TABLE "seasons" ADD COLUMN "start_precision" text;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "end_precision" text;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "age_ratings" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "logo" text;