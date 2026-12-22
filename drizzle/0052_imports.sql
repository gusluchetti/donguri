CREATE TABLE "last_imports" (
	"user_id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"made_at" timestamp NOT NULL,
	"changes" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "seasons" ADD COLUMN "mal_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "last_imports" ADD CONSTRAINT "last_imports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_seasons_mal" ON "seasons" USING gin ("mal_ids");