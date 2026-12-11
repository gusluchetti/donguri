DROP INDEX "idx_work_search_trgm";--> statement-breakpoint
DROP INDEX "idx_work_search_first1";--> statement-breakpoint
DROP INDEX "idx_work_search_first2";--> statement-breakpoint
DROP INDEX "idx_work_search_first3";--> statement-breakpoint
ALTER TABLE "work_search" ADD COLUMN "shorthand" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_work_search_trgm" ON "work_search" USING gin ("term" gin_trgm_ops) WHERE not shorthand;--> statement-breakpoint
CREATE INDEX "idx_work_search_first1" ON "work_search" USING btree (left("term", 1),"rank" DESC NULLS LAST) WHERE not shorthand;--> statement-breakpoint
CREATE INDEX "idx_work_search_first2" ON "work_search" USING btree (left("term", 2),"rank" DESC NULLS LAST) WHERE not shorthand;--> statement-breakpoint
CREATE INDEX "idx_work_search_first3" ON "work_search" USING btree (left("term", 3),"rank" DESC NULLS LAST) WHERE not shorthand;