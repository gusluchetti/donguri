DROP INDEX "idx_work_popularity_score";--> statement-breakpoint
DROP INDEX "idx_work_popularity_newest";--> statement-breakpoint
DROP INDEX "idx_work_popularity_oldest";--> statement-breakpoint
CREATE INDEX "idx_work_popularity_score" ON "work_popularity" USING btree ("score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_newest" ON "work_popularity" USING btree ("year" DESC NULLS LAST,"score" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_popularity_oldest" ON "work_popularity" USING btree ("year","score" DESC NULLS LAST);