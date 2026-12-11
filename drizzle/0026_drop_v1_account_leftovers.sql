ALTER TABLE "catalog_entries" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "catalog_entries" CASCADE;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_did_unique";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_google_id_unique";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_github_id_unique";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "did";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "google_id";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "github_id";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "email";