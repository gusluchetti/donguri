CREATE TABLE "igdb_games" (
	"work_id" text PRIMARY KEY NOT NULL,
	"lists" integer NOT NULL,
	"visits" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "igdb_games" ADD CONSTRAINT "igdb_games_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- A database that ran this work's first draft kept IGDB's numbers on work_popularity.
ALTER TABLE "work_popularity" DROP COLUMN IF EXISTS "igdb_lists";--> statement-breakpoint
ALTER TABLE "work_popularity" DROP COLUMN IF EXISTS "igdb_visits";
