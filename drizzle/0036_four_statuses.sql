ALTER TABLE "entries" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
-- The one-off move to the four statuses (planned, started, done, archived). It runs once, here.
-- Mastered stops being a status: it becomes a tag on a title that is done. A game that was
-- completed had its ending reached, so it is tagged finished. This runs before the statuses are
-- renamed, while the old names still say which rows these are.
UPDATE "entries" SET "tags" = ARRAY['finished', 'mastered'] WHERE "status" = 'mastered';--> statement-breakpoint
UPDATE "entries" SET "tags" = ARRAY['finished']
  FROM "works"
  WHERE "works"."wikidata_id" = "entries"."wikidata_id"
    AND "works"."kind" = 'game'
    AND "entries"."status" = 'completed';--> statement-breakpoint
-- A title that was mastered had no completion time (only "completed" kept one): it gets the time
-- of its last change. updated_at is left alone, so "last updated" still tells the truth.
-- synced_at is cleared so the new names reach each person's own repository at their next sign-in.
UPDATE "entries" SET
  "status" = CASE "status"
    WHEN 'in_progress' THEN 'started'
    WHEN 'on_hold' THEN 'started'
    WHEN 'completed' THEN 'done'
    WHEN 'mastered' THEN 'done'
    WHEN 'dropped' THEN 'archived'
  END,
  "completed_at" = CASE
    WHEN "status" IN ('completed', 'mastered') THEN COALESCE("completed_at", "updated_at")
  END,
  "synced_at" = NULL
  WHERE "status" IN ('in_progress', 'on_hold', 'completed', 'mastered', 'dropped');--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_status_valid" CHECK ("entries"."status" IN ('planned', 'started', 'done', 'archived'));--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_tags_valid" CHECK ("entries"."tags" <@ ARRAY['finished', 'mastered']::text[]);
