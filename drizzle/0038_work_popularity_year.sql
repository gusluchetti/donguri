ALTER TABLE "work_popularity" ADD COLUMN "year" smallint;--> statement-breakpoint
-- Every work gets its year now, so the lists by year are whole from the first request. The
-- importer keeps it current from here on.
UPDATE "work_popularity" p SET "year" = extract(year from w."release_date") FROM "works" w WHERE w."id" = p."work_id" AND w."release_date" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_work_popularity_newest" ON "work_popularity" USING btree ("year" DESC NULLS LAST,"score" DESC NULLS LAST,"work_id");--> statement-breakpoint
CREATE INDEX "idx_work_popularity_oldest" ON "work_popularity" USING btree ("year","score" DESC NULLS LAST,"work_id");
