-- Each title's genres beside its score, so a list of one genre need not open `works` for every
-- title it passes over.
-- Written by hand. The version before this one is still serving while this runs, and filling a new
-- column in place would lock its lists out from the first line to the last. So the table is built
-- anew beside the old one, which goes on being read, and takes its name at the very end.
-- Only the importer waits. The locks are taken in the order it writes the two tables.
LOCK TABLE "works", "work_popularity" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
CREATE TABLE "work_popularity_new" (LIKE "work_popularity" INCLUDING DEFAULTS);--> statement-breakpoint
ALTER TABLE "work_popularity_new" ADD COLUMN "genres" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
INSERT INTO "work_popularity_new" ("work_id", "views", "score", "year", "type", "genres")
  SELECT p."work_id", p."views", p."score", p."year", p."type", w."genres"
  FROM "work_popularity" p JOIN "works" w ON w."id" = p."work_id"
  ORDER BY p."score" DESC NULLS LAST;--> statement-breakpoint
ALTER TABLE "work_popularity_new" ADD CONSTRAINT "work_popularity_new_pkey" PRIMARY KEY ("work_id");--> statement-breakpoint
CREATE INDEX "new_work_popularity_score" ON "work_popularity_new" USING btree ("score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "new_work_popularity_newest" ON "work_popularity_new" USING btree ("year" DESC NULLS LAST,"score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "new_work_popularity_oldest" ON "work_popularity_new" USING btree ("year","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "new_work_popularity_type_score" ON "work_popularity_new" USING btree ("type","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "new_work_popularity_type_newest" ON "work_popularity_new" USING btree ("type","year" DESC NULLS LAST,"score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "new_work_popularity_type_oldest" ON "work_popularity_new" USING btree ("type","year","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_genres" ON "work_popularity_new" USING gin ("genres");--> statement-breakpoint
ALTER TABLE "work_popularity_new" ADD CONSTRAINT "work_popularity_new_work_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ANALYZE "work_popularity_new";--> statement-breakpoint
-- The swap needs both tables to itself for a moment, and the nightly backup reads them for minutes.
-- Waiting in line for it would hold up every page asked for meanwhile, so ask for half a second at
-- a time and let the pages through in between. After an hour, give up and leave all as it was.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '500ms', true);
  FOR attempt IN 1..1440 LOOP
    BEGIN
      LOCK TABLE "works", "work_popularity" IN ACCESS EXCLUSIVE MODE;
      PERFORM set_config('lock_timeout', '0', true);
      RETURN;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM pg_sleep(2);
    END;
  END LOOP;
  RAISE EXCEPTION 'works and work_popularity were in use for an hour; nothing was changed';
END $$;--> statement-breakpoint
DROP TABLE "work_popularity";--> statement-breakpoint
ALTER TABLE "work_popularity_new" RENAME TO "work_popularity";--> statement-breakpoint
ALTER TABLE "work_popularity" RENAME CONSTRAINT "work_popularity_new_pkey" TO "work_popularity_pkey";--> statement-breakpoint
ALTER TABLE "work_popularity" RENAME CONSTRAINT "work_popularity_new_work_id_fk" TO "work_popularity_work_id_works_id_fk";--> statement-breakpoint
ALTER INDEX "new_work_popularity_score" RENAME TO "idx_work_popularity_score";--> statement-breakpoint
ALTER INDEX "new_work_popularity_newest" RENAME TO "idx_work_popularity_newest";--> statement-breakpoint
ALTER INDEX "new_work_popularity_oldest" RENAME TO "idx_work_popularity_oldest";--> statement-breakpoint
ALTER INDEX "new_work_popularity_type_score" RENAME TO "idx_work_popularity_type_score";--> statement-breakpoint
ALTER INDEX "new_work_popularity_type_newest" RENAME TO "idx_work_popularity_type_newest";--> statement-breakpoint
ALTER INDEX "new_work_popularity_type_oldest" RENAME TO "idx_work_popularity_type_oldest";
