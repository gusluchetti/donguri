ALTER TABLE "work_popularity" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "work_popularity" ADD COLUMN "is_anime" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- The rows already there take their work's kind before the column is made to hold one always.
UPDATE "work_popularity" p SET "kind" = w."kind", "is_anime" = w."is_anime" FROM "works" w WHERE w."id" = p."work_id";--> statement-breakpoint
ALTER TABLE "work_popularity" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_work_popularity_kind_score" ON "work_popularity" USING btree ("kind","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_kind_newest" ON "work_popularity" USING btree ("kind","year" DESC NULLS LAST,"score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_kind_oldest" ON "work_popularity" USING btree ("kind","year","score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_anime_score" ON "work_popularity" USING btree ("score" DESC NULLS LAST) WHERE is_anime;--> statement-breakpoint
CREATE INDEX "idx_work_popularity_anime_newest" ON "work_popularity" USING btree ("year" DESC NULLS LAST,"score" DESC NULLS LAST) WHERE is_anime;--> statement-breakpoint
CREATE INDEX "idx_work_popularity_anime_oldest" ON "work_popularity" USING btree ("year","score" DESC NULLS LAST) WHERE is_anime;