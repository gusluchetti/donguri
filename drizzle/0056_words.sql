-- The words of titles and entries: a title's type and format, an entry's status and marks.
-- Written by hand. The version before this one is still serving while it runs, so the long part
-- (filling 0055's empty columns) comes first and blocks no page, what is renamed is read by place
-- there (works.search.ts of 0055), and the columns it still reads are dropped by the next release.
UPDATE "works" SET "type" = CASE WHEN "is_anime" AND "kind" IN ('tv', 'movie') THEN 'anime' ELSE "kind" END, "format" = "subkind";--> statement-breakpoint
UPDATE "work_popularity" SET "kind" = 'anime' WHERE "is_anime" AND "kind" IN ('tv', 'movie');--> statement-breakpoint
UPDATE "work_search" SET "kind" = 'anime' WHERE "is_anime" AND "kind" IN ('tv', 'movie');--> statement-breakpoint
UPDATE "work_search_words" SET "kind" = 'anime' WHERE "is_anime" AND "kind" IN ('tv', 'movie');--> statement-breakpoint
ANALYZE "work_popularity" ("kind"), "work_search" ("kind"), "work_search_words" ("kind"), "works" ("type", "format");--> statement-breakpoint
ALTER TABLE "entries" DROP CONSTRAINT "entries_status_valid";--> statement-breakpoint
UPDATE "entries" SET
  "status" = CASE "status" WHEN 'planned' THEN 'next' WHEN 'started' THEN 'current' WHEN 'done' THEN 'complete' ELSE 'archive' END,
  "marks" = array_replace(array_replace("tags", 'finished', 'story'), 'mastered', '100%');--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_status_valid" CHECK ("entries"."status" IN ('next', 'current', 'complete', 'archive'));--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_marks_valid" CHECK ("entries"."marks" <@ ARRAY['story', '100%']::text[]);--> statement-breakpoint
ALTER TABLE "work_popularity" RENAME COLUMN "kind" TO "type";--> statement-breakpoint
ALTER TABLE "work_search" RENAME COLUMN "kind" TO "type";--> statement-breakpoint
ALTER TABLE "work_search_words" RENAME COLUMN "kind" TO "type";--> statement-breakpoint
DROP INDEX "idx_work_popularity_anime_score", "idx_work_popularity_anime_newest", "idx_work_popularity_anime_oldest";--> statement-breakpoint
ALTER INDEX "idx_work_popularity_kind_score" RENAME TO "idx_work_popularity_type_score";--> statement-breakpoint
ALTER INDEX "idx_work_popularity_kind_newest" RENAME TO "idx_work_popularity_type_newest";--> statement-breakpoint
ALTER INDEX "idx_work_popularity_kind_oldest" RENAME TO "idx_work_popularity_type_oldest";--> statement-breakpoint
ALTER INDEX "idx_work_search_words_kind" RENAME TO "idx_work_search_words_type";--> statement-breakpoint
ALTER TABLE "works" ALTER COLUMN "type" SET NOT NULL, ADD CONSTRAINT "works_type_valid" CHECK ("works"."type" = "works"."kind" or ("works"."type" = 'anime' and "works"."kind" in ('tv', 'movie')));
