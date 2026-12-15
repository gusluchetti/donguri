CREATE TABLE "work_popularity" (
	"work_id" text PRIMARY KEY NOT NULL,
	"views" bigint DEFAULT 0 NOT NULL,
	"score" double precision
);
--> statement-breakpoint
DROP INDEX "idx_works_kind_sitelinks";--> statement-breakpoint
ALTER TABLE "work_popularity" ADD CONSTRAINT "work_popularity_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_work_popularity_score" ON "work_popularity" USING btree ("score" DESC NULLS LAST,"work_id");--> statement-breakpoint
-- Every work has a score from the first moment, so the lists that order by it are never empty:
-- its place among its kind by sitelinks, the one signal already stored. The importer replaces
-- it with the real score at its next run (catalog/popularity.ts).
INSERT INTO "work_popularity" ("work_id", "score")
SELECT "id", percent_rank() OVER (PARTITION BY "kind" ORDER BY "sitelinks", "id") FROM "works";
