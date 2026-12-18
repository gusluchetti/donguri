ALTER TABLE "entities" ADD COLUMN "search_key" text;--> statement-breakpoint
CREATE INDEX "idx_entities_search_key_trgm" ON "entities" USING gin ("search_key" gin_trgm_ops);