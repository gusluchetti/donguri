CREATE TABLE "import_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"stage" text NOT NULL,
	"started_at" timestamp NOT NULL,
	"duration_ms" integer NOT NULL,
	"ok" boolean NOT NULL,
	"counts" jsonb NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "wikidata_redirects" (
	"from_id" text PRIMARY KEY NOT NULL,
	"to_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "import_hash" text;--> statement-breakpoint
CREATE INDEX "idx_import_runs_stage" ON "import_runs" USING btree ("stage","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_wikidata_redirects_to" ON "wikidata_redirects" USING btree ("to_id");