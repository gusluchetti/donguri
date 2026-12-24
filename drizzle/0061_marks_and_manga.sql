-- Manga is a type of comic, as anime is of a series or a movie; an anime movie says it is a film.
-- "complete" is "done", which no longer says that all of it was gone through: the mark "finished"
-- does, for every kind, in the place of a game's "story". The updates are written by hand; the
-- first comes before anything that keeps pages waiting for a table.
UPDATE "works" SET "format" = 'film' WHERE "type" = 'anime' AND "kind" = 'movie' AND "format" IS NULL;--> statement-breakpoint
ALTER TABLE "entries" DROP CONSTRAINT "entries_status_valid";--> statement-breakpoint
ALTER TABLE "entries" DROP CONSTRAINT "entries_marks_valid";--> statement-breakpoint
UPDATE "entries" SET "marks" = array_replace("marks", 'story', 'finished') WHERE 'story' = ANY("marks");--> statement-breakpoint
UPDATE "entries" SET "marks" = array_prepend('finished', "marks")
  WHERE "status" = 'complete' AND NOT 'finished' = ANY("marks")
  AND NOT EXISTS (SELECT FROM "works" WHERE "works"."wikidata_id" = "entries"."wikidata_id" AND "works"."kind" = 'game');--> statement-breakpoint
UPDATE "entries" SET "status" = 'done' WHERE "status" = 'complete';--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_status_valid" CHECK ("entries"."status" IN ('next', 'current', 'done', 'archive'));--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_marks_valid" CHECK ("entries"."marks" <@ ARRAY['finished', '100%', 'theater', 'dub', 'audiobook', 'concert', 'vinyl']::text[]);--> statement-breakpoint
ALTER TABLE "works" DROP CONSTRAINT "works_type_valid";--> statement-breakpoint
UPDATE "works" SET "kind" = 'comic' WHERE "kind" = 'manga';--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_type_valid" CHECK ("works"."type" = "works"."kind" or ("works"."type" = 'anime' and "works"."kind" in ('tv', 'movie')) or ("works"."type" = 'manga' and "works"."kind" = 'comic'));
