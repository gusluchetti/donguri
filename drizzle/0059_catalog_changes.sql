CREATE TABLE "catalog_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "catalog_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"at" timestamp DEFAULT now() NOT NULL,
	"wikidata_id" text NOT NULL,
	"part" text,
	"field" text NOT NULL,
	"before" jsonb,
	"after" jsonb
);
--> statement-breakpoint
CREATE INDEX "idx_catalog_changes_at" ON "catalog_changes" USING btree ("at");--> statement-breakpoint
CREATE INDEX "idx_catalog_changes_title" ON "catalog_changes" USING btree ("wikidata_id","at");