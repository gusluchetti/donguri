/** Read queries over the catalog v2 tables. Server-side only. */
import { and, asc, eq, gt, gte, inArray, isNotNull, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { storedEpisodeCount } from "~/catalog/feed";
import { getDb } from "~/db";
import {
  episodes,
  podcastEpisodes,
  seasons,
  type Work,
  type WorkKind,
  wikidataRedirects,
  workExternalIds,
  workPopularity,
  works,
} from "~/db/schema";
import { searchWorkIds } from "./works.search";
import type { WorkSort } from "./works.view";

export interface WorkFilter {
  kind?: WorkKind;
  anime?: boolean;
}

export interface WorkPage {
  items: Work[];
  nextCursor: string | null;
}

// "<score>:<id>" of the last row, with its year in front in the lists by year. A score is as
// JavaScript writes it: "1", "0.25", and "5.5e-7" for the very smallest.
const CURSOR = /^(?:(\d{1,4}):)?(\d(?:\.\d+)?(?:e-\d+)?):([0-9A-Z]{26})$/;

/**
 * Keyset-paged list: best known first, or by year with the best known of each year first.
 * Works not scored yet (minutes, after they arrive) end the list by popularity and are left
 * out of the lists by year, as are works with no release date.
 */
export async function listWorkRows(
  filter: WorkFilter,
  { cursor, limit, sort = "popular" }: { cursor?: string; limit: number; sort?: WorkSort },
): Promise<WorkPage> {
  const { year, score, workId } = workPopularity;
  const conditions: (SQL | undefined)[] = [];
  if (filter.kind) conditions.push(eq(works.kind, filter.kind));
  if (filter.anime !== undefined) conditions.push(eq(works.isAnime, filter.anime));
  if (sort === "newest") conditions.push(lte(year, new Date().getUTCFullYear()));
  if (sort === "oldest") conditions.push(isNotNull(year));
  if (sort !== "popular") conditions.push(isNotNull(score));

  const match = cursor?.match(CURSOR);
  if (match && (match[1] !== undefined) === (sort !== "popular")) {
    const [lastYear, lastScore] = [Number(match[1]), Number.parseFloat(match[2])];
    // Within one year, or in the list by popularity: what comes after the last row.
    const after = or(lt(score, lastScore), and(eq(score, lastScore), gt(workId, match[3])));
    // The first condition of each is implied by the second; it is what lets the index start
    // at the cursor instead of walking every row before it.
    if (sort === "popular") conditions.push(lte(score, lastScore), after);
    if (sort === "newest") conditions.push(lte(year, lastYear), or(lt(year, lastYear), after));
    if (sort === "oldest") conditions.push(gte(year, lastYear), or(gt(year, lastYear), after));
  }

  // Each order is written as its index is built ("desc nulls last"); without that the index
  // goes unused and every page sorts the whole table.
  const byScore = [sql`${score} desc nulls last`, workId];
  const order = {
    popular: byScore,
    newest: [sql`${year} desc nulls last`, ...byScore],
    oldest: [year, ...byScore],
  }[sort];
  const rows = await getDb()
    .select({ work: works, score, year })
    .from(workPopularity)
    .innerJoin(works, eq(works.id, workId))
    .where(and(...conditions))
    .orderBy(...order)
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const more = rows.length > limit && last && last.score !== null;
  return {
    items: page.map((row) => row.work),
    nextCursor: more
      ? `${sort === "popular" ? "" : `${last.year}:`}${last.score}:${last.work.id}`
      : null,
  };
}

/**
 * Search results, best match first. One page only: search is capped, not paged. By year, the
 * same results are put in order of their years, best match first within a year.
 */
export async function searchWorkRows(
  query: string,
  filter: WorkFilter,
  limit: number,
  sort: WorkSort = "popular",
): Promise<WorkPage> {
  const db = getDb();
  const ids = await searchWorkIds(db, query, { ...filter, limit });
  if (ids.length === 0) return { items: [], nextCursor: null };
  const rows = await db.select().from(works).where(inArray(works.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
  if (sort !== "popular") {
    // "2008-07-18" and "2008-01-01" are the same year; undated works go last either way.
    const yearOf = (work: Work) => work.releaseDate?.slice(0, 4);
    const dated = items.filter((work) => yearOf(work));
    const way = sort === "newest" ? -1 : 1;
    dated.sort((x, y) => way * Number(yearOf(x)) - way * Number(yearOf(y)));
    return { items: [...dated, ...items.filter((work) => !yearOf(work))], nextCursor: null };
  }
  return { items, nextCursor: null };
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
  /**
   * "wikidata": a season item. "total": the series' episode count shown as one run. "feed": a
   * podcast's episodes, from its feed, as one run.
   */
  dataSource: string;
}

/** What ends the id of a podcast's one run of episodes: "Q109943806-feed". */
const FEED_RUN = "-feed";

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
  // A podcast's one run of episodes, from its feed.
  if (seasonId.endsWith(FEED_RUN)) {
    const rows = await getDb()
      .select()
      .from(podcastEpisodes)
      .where(eq(podcastEpisodes.workWikidataId, seasonId.slice(0, -FEED_RUN.length)))
      .orderBy(asc(podcastEpisodes.number));
    return rows.map((row) => ({ number: row.number, title: row.title, airDate: row.publishedOn }));
  }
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
  if (work.kind === "podcast") {
    // Its feed's episodes as one run; before the feed is read, the count Wikidata gives.
    const episodeCount = (await storedEpisodeCount(work.wikidataId)) || work.episodeCount;
    if (!episodeCount) return [];
    return [
      {
        id: `${work.wikidataId}${FEED_RUN}`,
        seasonNumber: 1,
        episodeCount,
        title: null,
        dataSource: "feed",
      },
    ];
  }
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
 * How many times likelier Shuffle is to land on the best-known title of a kind than on the
 * least known. At 4 the best-known tenth comes up in 19 shuffles of 100 where an even pick
 * gives it 10, and the lesser-known half in 31 where it had 50: most shuffles are still
 * titles few have heard of. 1 is an even pick.
 */
export const SHUFFLE_LEAN = 4;

/**
 * Ordering by this and taking the first row picks one row at random, each with a chance in
 * proportion to its weight: 1 for a score of 0, rising with the square of the score to
 * SHUFFLE_LEAN for a score of 1. (The smallest of several exponential waits belongs to a row
 * as often as its rate is of the sum of the rates.)
 */
export const shuffleKey = (score: SQL): SQL =>
  sql`-ln(1 - random()) / (1 + ${sql.raw(String(SHUFFLE_LEAN - 1))} * power(coalesce(${score}, 0), 2))`;

/**
 * A random work's QID, leaning toward known titles (see SHUFFLE_LEAN). Shuffling the whole
 * catalog took half a second in production, so this picks from a random thousandth of the
 * table's pages: some 600 titles, in a few milliseconds. A table of a few pages is seldom
 * sampled at all; then the pick is from the whole of it, which is as quick.
 */
export async function randomWorkId(): Promise<string | null> {
  const db = getDb();
  const pick = (from: SQL) =>
    db.execute<{ id: string }>(sql`
      select w.wikidata_id as id
      from ${from}
      left join ${workPopularity} p on p.work_id = w.id
      order by ${shuffleKey(sql`p.score`)}
      limit 1`);
  const [sampled] = await pick(sql`${works} w tablesample system (0.1)`);
  if (sampled) return sampled.id;
  const [row] = await pick(sql`${works} w`);
  return row?.id ?? null;
}
