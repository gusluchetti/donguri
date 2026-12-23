ALTER TABLE "work_summaries" ADD COLUMN "language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_summaries" DROP CONSTRAINT "work_summaries_pkey";--> statement-breakpoint
ALTER TABLE "work_summaries" ADD CONSTRAINT "work_summaries_wikidata_id_language_pk" PRIMARY KEY("wikidata_id","language");
