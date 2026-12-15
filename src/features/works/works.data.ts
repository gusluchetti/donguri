/** Read queries over the catalog v2 tables. Server-side only. */
import { and, asc, eq, inArray, isNotNull, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { getDb } from "~/db";
import {
  episodes,
  seasons,
  type Work,
  type WorkKind,
  wikidataRedirects,
  workExternalIds,
  workPopularity,
  works,
} from "~/db/schema";
import { searchWorkIds } from "./works.search";

export interface WorkFilter {
  kind?: WorkKind;
  anime?: boolean;
}

export interface WorkPage {
  items: Work[];
  nextCursor: string | null;
}

// A score as JavaScript writes it: "1", "0.25", and "5.5e-7" for the very smallest.
const CURSOR = /^(\d(?:\.\d+)?(?:e-\d+)?):([0-9A-Z]{26})$/;

/**
 * Keyset-paged list, best known first. The cursor is "<score>:<id>" of the last row; works not
 * scored yet (minutes, after they arrive) come at the very end and end the list.
 */
export async function listWorkRows(
  filter: WorkFilter,
  { cursor, limit }: { cursor?: string; limit: number },
): Promise<WorkPage> {
  const conditions: (SQL | undefined)[] = [];
  if (filter.kind) conditions.push(eq(works.kind, filter.kind));
  if (filter.anime !== undefined) conditions.push(eq(works.isAnime, filter.anime));
  const match = cursor?.match(CURSOR);
  if (match) {
    const score = Number.parseFloat(match[1]);
    conditions.push(
      // The first line is implied by the second; it is what lets the index start at the
      // cursor instead of walking every row before it.
      lte(workPopularity.score, score),
      or(
        lt(workPopularity.score, score),
        and(eq(workPopularity.score, score), sql`${workPopularity.workId} > ${match[2]}`),
      ),
    );
  }

  const rows = await getDb()
    .select({ work: works, score: workPopularity.score })
    .from(workPopularity)
    .innerJoin(works, eq(works.id, workPopularity.workId))
    .where(and(...conditions))
    // "nulls last" is what the index on the score is built with; without it the index goes
    // unused and every page sorts the whole table.
    .orderBy(sql`${workPopularity.score} desc nulls last`, workPopularity.workId)
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => row.work),
    nextCursor:
      rows.length > limit && last && last.score !== null ? `${last.score}:${last.work.id}` : null,
  };
}

/** Search results, best match first. One page only: search is capped, not paged. */
export async function searchWorkRows(
  query: string,
  filter: WorkFilter,
  limit: number,
): Promise<WorkPage> {
  const db = getDb();
  const ids = await searchWorkIds(db, query, { ...filter, limit });
  if (ids.length === 0) return { items: [], nextCursor: null };
  const rows = await db.select().from(works).where(inArray(works.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    items: ids.map((id) => byId.get(id)).filter((row) => row !== undefined),
    nextCursor: null,
  };
}

export async function getWorkWithIds(
  wikidataId: string,
): Promise<{ work: Work; externalIds: { source: string; value: string }[] } | null> {
  const db = getDb();
  let [work] = await db.select().from(works).where(eq(works.wikidataId, wikidataId)).limit(1);
  if (!work) {
    // Wikidata may have merged this item into another: answer with the survivor, whose id
    // tells the caller to redirect.
    const [merged] = await db
      .select({ toId: wikidataRedirects.toId })
      .from(wikidataRedirects)
      .where(eq(wikidataRedirects.fromId, wikidataId))
      .limit(1);
    if (!merged) return null;
    [work] = await db.select().from(works).where(eq(works.wikidataId, merged.toId)).limit(1);
    if (!work) return null;
  }
  const externalIds = await db
    .select({ source: workExternalIds.source, value: workExternalIds.value })
    .from(workExternalIds)
    .where(eq(workExternalIds.workId, work.id));
  return { work, externalIds };
}

/** A season as the episode tracker draws it. */
export interface SeasonRow {
  id: string;
  seasonNumber: number;
  episodeCount: number | null;
  title: string | null;
  /** "wikidata": a season item. "total": the series' episode count shown as one run. */
  dataSource: string;
}

export interface EpisodeInfo {
  number: number;
  title: string | null;
  airDate: string | null;
}

/**
 * A season's numbered episodes, in order, where Wikidata has them; the first item wins where two
 * share a number. Read on its own, not with the title page: a long-running show has thousands.
 */
export async function episodesOfSeason(seasonId: string): Promise<EpisodeInfo[]> {
  const rows = await getDb()
    .select()
    .from(episodes)
    .where(and(eq(episodes.seasonWikidataId, seasonId), isNotNull(episodes.number)))
    .orderBy(asc(episodes.number), asc(episodes.wikidataId));
  const listed: EpisodeInfo[] = [];
  for (const row of rows) {
    if (listed.at(-1)?.number !== row.number) {
      listed.push({ number: row.number as number, title: row.title, airDate: row.airDate });
    }
  }
  return listed;
}

/**
 * The seasons of a series, in order. Wikidata has season items for a minority of series, and
 * episode counts on fewer still; where they cannot say how many episodes there are, the
 * series' own episode count is offered as a single run so progress can still be tracked.
 */
export async function seasonsOf(work: Work): Promise<SeasonRow[]> {
  if (work.kind !== "tv") return [];
  const rows = await getDb()
    .select()
    .from(seasons)
    .where(eq(seasons.seriesWikidataId, work.wikidataId))
    .orderBy(asc(seasons.number), asc(seasons.wikidataId));
  // A season's own count, else the number of episode items that point at it.
  const countOf = (season: (typeof rows)[number]) => season.episodeCount ?? season.episodeItems;
  // Two items claiming the same season number: keep the one that knows its episodes.
  const byNumber = new Map<number, (typeof rows)[number]>();
  for (const row of rows) {
    const kept = byNumber.get(row.number);
    if (!kept || (countOf(kept) === null && countOf(row) !== null)) {
      byNumber.set(row.number, row);
    }
  }
  const listed = [...byNumber.values()];
  if (listed.some((season) => countOf(season) !== null)) {
    return listed.map((season) => ({
      id: season.wikidataId,
      seasonNumber: season.number,
      episodeCount: countOf(season),
      title: season.title,
      dataSource: "wikidata",
    }));
  }
  if (!work.episodeCount) return [];
  return [
    {
      id: `${work.wikidataId}-all`,
      seasonNumber: 1,
      episodeCount: work.episodeCount,
      title: null,
      dataSource: "total",
    },
  ];
}

/**
 * A random work's QID. Shuffling the whole catalog took half a second in production, so this
 * shuffles a random thousandth of the table's pages: some 600 titles, in a millisecond. A table
 * of a few pages is seldom sampled at all; then the whole of it is shuffled, which is as quick.
 */
export async function randomWorkId(): Promise<string | null> {
  const db = getDb();
  const [sampled] = await db.execute<{ id: string }>(
    sql`select ${works.wikidataId} as id from ${works} tablesample system (0.1) order by random() limit 1`,
  );
  if (sampled) return sampled.id;
  const [row] = await db
    .select({ wikidataId: works.wikidataId })
    .from(works)
    .orderBy(sql`random()`)
    .limit(1);
  return row?.wikidataId ?? null;
}
