CREATE TABLE "activity_days" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"changes" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "activity_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "activity_days" ADD CONSTRAINT "activity_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "replay_count";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "watched_on";--> statement-breakpoint
ALTER TABLE "entries" DROP COLUMN "watched_episodes";--> statement-breakpoint
-- The days already known: when each title was added, first done and last changed (UTC).
INSERT INTO "activity_days" ("user_id", "day", "changes")
SELECT "user_id", "day", count(*) FROM (
  SELECT DISTINCT e."id", e."user_id", at::date AS "day"
  FROM "entries" e, unnest(ARRAY[e."created_at", e."completed_at", e."updated_at"]) AS at
  WHERE at IS NOT NULL
) known GROUP BY "user_id", "day";
