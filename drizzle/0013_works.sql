CREATE TABLE "work_external_ids" (
	"work_id" text NOT NULL,
	"source" text NOT NULL,
	"value" text NOT NULL,
	CONSTRAINT "work_external_ids_work_id_source_value_pk" PRIMARY KEY("work_id","source","value")
);
--> statement-breakpoint
CREATE TABLE "work_titles" (
	"work_id" text NOT NULL,
	"language" text NOT NULL,
	"title" text NOT NULL,
	"is_alias" boolean DEFAULT false NOT NULL,
	CONSTRAINT "work_titles_work_id_language_title_pk" PRIMARY KEY("work_id","language","title")
);
--> statement-breakpoint
CREATE TABLE "works" (
	"id" text PRIMARY KEY NOT NULL,
	"wikidata_id" text NOT NULL,
	"kind" text NOT NULL,
	"subkind" text,
	"is_anime" boolean DEFAULT false NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"original_language" text,
	"description" text,
	"release_date" date,
	"release_precision" text,
	"runtime_minutes" integer,
	"countries" text[] DEFAULT '{}'::text[] NOT NULL,
	"sitelinks" integer DEFAULT 0 NOT NULL,
	"wikidata_revision" bigint,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "works_wikidata_id_unique" UNIQUE("wikidata_id")
);
--> statement-breakpoint
ALTER TABLE "work_external_ids" ADD CONSTRAINT "work_external_ids_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_titles" ADD CONSTRAINT "work_titles_work_id_works_id_fk" FOREIGN KEY ("work_id") REFERENCES "public"."works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_work_external_ids_lookup" ON "work_external_ids" USING btree ("source","value");--> statement-breakpoint
CREATE INDEX "idx_works_kind_sitelinks" ON "works" USING btree ("kind","sitelinks" DESC NULLS LAST,"id");