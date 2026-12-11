CREATE TABLE "seasons" (
	"wikidata_id" text PRIMARY KEY NOT NULL,
	"series_wikidata_id" text NOT NULL,
	"number" integer NOT NULL,
	"title" text,
	"episode_count" integer,
	"start_date" date,
	"import_hash" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "watched_episodes" jsonb;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "episode_progress" integer;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "episode_count" integer;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "season_count" integer;--> statement-breakpoint
CREATE INDEX "idx_seasons_series" ON "seasons" USING btree ("series_wikidata_id","number");