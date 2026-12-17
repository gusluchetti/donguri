ALTER TABLE "users" ADD COLUMN "share_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_share_name_unique" UNIQUE("share_name");