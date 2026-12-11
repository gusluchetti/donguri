CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE "work_search" (
	"work_id" text NOT NULL,
	"term" text NOT NULL,
	"kind" text NOT NULL,
	"is_anime" boolean DEFAULT false NOT NULL,
	"rank" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "work_search_work_id_term_pk" PRIMARY KEY("work_id","term")
);
--> statement-breakpoint
ALTER TABLE "work_search" ADD CONSTRAINT "work_search_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_work_search_prefix" ON "work_search" USING btree ("term" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "idx_work_search_trgm" ON "work_search" USING gin ("term" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_work_search_first1" ON "work_search" USING btree (left("term", 1),"rank" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_search_first2" ON "work_search" USING btree (left("term", 2),"rank" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_work_search_first3" ON "work_search" USING btree (left("term", 3),"rank" DESC NULLS LAST);