CREATE TABLE "entities" (
	"wikidata_id" text PRIMARY KEY NOT NULL,
	"name" text
);
--> statement-breakpoint
CREATE TABLE "work_entities" (
	"work_wikidata_id" text NOT NULL,
	"role" text NOT NULL,
	"entity_wikidata_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	CONSTRAINT "work_entities_work_wikidata_id_role_entity_wikidata_id_pk" PRIMARY KEY("work_wikidata_id","role","entity_wikidata_id")
);
--> statement-breakpoint
CREATE INDEX "idx_work_entities_entity" ON "work_entities" USING btree ("entity_wikidata_id","role");