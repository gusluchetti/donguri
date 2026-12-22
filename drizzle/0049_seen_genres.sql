ALTER TABLE "entries" ADD COLUMN "seen" jsonb;--> statement-breakpoint
CREATE INDEX "idx_works_genres" ON "works" USING gin ("genres");--> statement-breakpoint
-- What is known today of every title already in a catalog, as `knownNow` in entries.data.ts
-- reads it, so that what arrives from here on is news.
UPDATE "entries" SET "seen" = k."known" FROM (
  SELECT w."wikidata_id", jsonb_build_object(
    'seasons', count(DISTINCT s."number"),
    'episodes', greatest(w."episode_count", sum(coalesce(s."episode_count", s."episode_items")), 0),
    'volumes', coalesce(w."volume_count", 0),
    'dates', num_nonnulls(w."release_date", w."end_date")) AS "known"
  FROM "works" w
  LEFT JOIN "seasons" s ON s."series_wikidata_id" = w."wikidata_id"
  WHERE w."kind" IN ('tv', 'manga', 'comic')
    AND w."wikidata_id" IN (SELECT "wikidata_id" FROM "entries")
  GROUP BY w."id"
) k WHERE k."wikidata_id" = "entries"."wikidata_id";
