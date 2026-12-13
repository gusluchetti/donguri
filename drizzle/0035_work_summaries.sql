CREATE TABLE "work_summaries" (
	"wikidata_id" text PRIMARY KEY NOT NULL,
	"article" text,
	"extract" text,
	"checked_at" timestamp DEFAULT now() NOT NULL,
	"fetched_at" timestamp
);
