CREATE TABLE "podcast_episodes" (
	"work_wikidata_id" text NOT NULL,
	"guid" text NOT NULL,
	"number" integer NOT NULL,
	"title" text,
	"published_on" text,
	"duration_seconds" integer,
	CONSTRAINT "podcast_episodes_work_wikidata_id_guid_pk" PRIMARY KEY("work_wikidata_id","guid")
);
--> statement-breakpoint
CREATE TABLE "podcast_feeds" (
	"work_wikidata_id" text PRIMARY KEY NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_podcast_episodes_number" ON "podcast_episodes" USING btree ("work_wikidata_id","number");