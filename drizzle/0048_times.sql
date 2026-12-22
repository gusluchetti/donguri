ALTER TABLE "entries" ADD COLUMN "times" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "note_spoilers" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "note_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Each entry's count of times, one day and episodes become a list of times through, as
-- `timesFromOld` in entries.tracking.ts does for a record: the day and the rating belong to the
-- last time, and only the last can be open. The old columns stay for the version still running.
WITH "old" AS (
  SELECT "id", "status", "rating", "watched_on",
    CASE
      WHEN "watched_episodes" IS NULL OR jsonb_typeof("watched_episodes") <> 'object' THEN '[]'::jsonb
      WHEN jsonb_typeof("watched_episodes" -> 'runs') = 'array' THEN "watched_episodes" -> 'runs'
      ELSE jsonb_build_array("watched_episodes")
    END AS "runs",
    greatest("replay_count", 0) AS "more"
  FROM "entries"
), "counted" AS (
  SELECT *,
    CASE WHEN "status" = 'planned' THEN greatest(
      CASE WHEN "more" > 0 THEN "more" + 1 ELSE 0 END,
      (SELECT count(*)::int FROM jsonb_array_elements("runs") r
        WHERE jsonb_path_exists(r, '$.*.*')),
      CASE WHEN "watched_on" IS NOT NULL THEN 1 ELSE 0 END)
    ELSE greatest("more" + 1, jsonb_array_length("runs")) END AS "n"
  FROM "old"
), "listed" AS (
  SELECT c."id", jsonb_agg(
    jsonb_build_object('done', d."done")
    || CASE WHEN i = c."n" AND c."watched_on" IS NOT NULL
      THEN jsonb_build_object(CASE WHEN d."done" THEN 'finishedOn' ELSE 'startedOn' END,
        to_char(c."watched_on", 'YYYY-MM-DD')) ELSE '{}'::jsonb END
    || CASE WHEN i = c."n" AND c."rating" IS NOT NULL
      THEN jsonb_build_object('rating', c."rating") ELSE '{}'::jsonb END
    || CASE WHEN c."runs" -> (i - 1) IS NOT NULL
      THEN jsonb_build_object('episodes', c."runs" -> (i - 1)) ELSE '{}'::jsonb END
    ORDER BY i) AS "times"
  FROM "counted" c
  CROSS JOIN LATERAL generate_series(1, c."n") AS i
  CROSS JOIN LATERAL (SELECT c."status" = 'done' OR i < c."n"
    OR (c."watched_on" IS NOT NULL AND c."status" <> 'started')
    OR (c."status" = 'planned'
      AND NOT coalesce(jsonb_path_exists(c."runs" -> (i - 1), '$.*.*'), false)) AS "done") d
  GROUP BY c."id"
)
UPDATE "entries" SET "times" = "listed"."times" FROM "listed" WHERE "listed"."id" = "entries"."id";
