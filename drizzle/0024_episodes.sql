CREATE TABLE "episodes" (
	"wikidata_id" text PRIMARY KEY NOT NULL,
	"season_wikidata_id" text NOT NULL,
	"number" integer,
	"title" text,
	"air_date" date
);
--> statement-breakpoint
CREATE INDEX "idx_episodes_season" ON "episodes" USING btree ("season_wikidata_id","number");