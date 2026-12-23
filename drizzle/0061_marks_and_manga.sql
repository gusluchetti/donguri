-- Manga is a type of comic, as anime is of a series or a movie; an anime movie says it is a film; and
-- there are marks for more than games. The updates are written by hand; the first comes before
-- anything that keeps pages waiting for the table.
UPDATE "works" SET "format" = 'film' WHERE "type" = 'anime' AND "kind" = 'movie' AND "format" IS NULL;--> statement-breakpoint
ALTER TABLE "entries" DROP CONSTRAINT "entries_marks_valid";--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_marks_valid" CHECK ("entries"."marks" <@ ARRAY['story', '100%', 'theater', 'dub', 'audiobook', 'concert', 'vinyl']::text[]);--> statement-breakpoint
ALTER TABLE "works" DROP CONSTRAINT "works_type_valid";--> statement-breakpoint
UPDATE "works" SET "kind" = 'comic' WHERE "kind" = 'manga';--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_type_valid" CHECK ("works"."type" = "works"."kind" or ("works"."type" = 'anime' and "works"."kind" in ('tv', 'movie')) or ("works"."type" = 'manga' and "works"."kind" = 'comic'));
