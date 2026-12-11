CREATE TABLE "collection_members" (
	"work_wikidata_id" text NOT NULL,
	"collection_wikidata_id" text NOT NULL,
	"ordinal" integer,
	CONSTRAINT "collection_members_work_wikidata_id_collection_wikidata_id_pk" PRIMARY KEY("work_wikidata_id","collection_wikidata_id")
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"wikidata_id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"sitelinks" integer DEFAULT 0 NOT NULL,
	"import_hash" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_relations" (
	"from_wikidata_id" text NOT NULL,
	"type" text NOT NULL,
	"to_wikidata_id" text NOT NULL,
	CONSTRAINT "work_relations_from_wikidata_id_type_to_wikidata_id_pk" PRIMARY KEY("from_wikidata_id","type","to_wikidata_id")
);
--> statement-breakpoint
CREATE INDEX "idx_collection_members_collection" ON "collection_members" USING btree ("collection_wikidata_id");--> statement-breakpoint
CREATE INDEX "idx_work_relations_to" ON "work_relations" USING btree ("to_wikidata_id","type");