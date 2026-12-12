-- The column goes first: it holds the foreign key into the table.
ALTER TABLE "users" DROP COLUMN "subscription_id";--> statement-breakpoint
DROP TABLE "subscriptions";
