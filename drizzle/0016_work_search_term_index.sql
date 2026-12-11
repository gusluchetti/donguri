DROP INDEX "idx_work_search_prefix";--> statement-breakpoint
CREATE INDEX "idx_work_search_term" ON "work_search" USING btree ("term" text_pattern_ops,"rank" DESC NULLS LAST);