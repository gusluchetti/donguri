CREATE TABLE "album_tracks" (
	"work_wikidata_id" text PRIMARY KEY NOT NULL,
	"tracks" jsonb NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tvmaze_episodes" (
	"work_wikidata_id" text NOT NULL,
	"season" integer NOT NULL,
	"number" integer NOT NULL,
	"title" text,
	"air_date" text,
	CONSTRAINT "tvmaze_episodes_work_wikidata_id_season_number_pk" PRIMARY KEY("work_wikidata_id","season","number")
);
--> statement-breakpoint
CREATE TABLE "tvmaze_shows" (
	"work_wikidata_id" text PRIMARY KEY NOT NULL,
	"tvmaze_id" integer NOT NULL,
	"changed" integer NOT NULL,
	"as_run" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_pictures" (
	"work_wikidata_id" text PRIMARY KEY NOT NULL,
	"file" text NOT NULL,
	"name" text NOT NULL,
	"ending" text NOT NULL,
	"license" text NOT NULL,
	"license_url" text,
	"author" text
);
--> statement-breakpoint
ALTER TABLE "tvmaze_episodes" ADD CONSTRAINT "tvmaze_episodes_work_wikidata_id_tvmaze_shows_work_wikidata_id_fk" FOREIGN KEY ("work_wikidata_id") REFERENCES "public"."tvmaze_shows"("work_wikidata_id") ON DELETE cascade ON UPDATE no action;