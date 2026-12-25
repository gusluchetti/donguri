/** Read queries over the catalog v2 tables. Server-side only. */
import { and, arrayContains, asc, eq, inArray, isNotNull, lte, type SQL, sql } from "drizzle-orm";
import { storedEpisodeCount } from "~/catalog/feed";
import { tvmazeEpisodesOf, tvmazeSeasons } from "~/catalog/tvmaze";
import { getDb } from "~/db";
import {
  entries,
  episodes,
  podcastEpisodes,
  seasons,
  type Work,
  type WorkType,
  wikidataRedirects,
  workExternalIds,
  workPopularity,
  works,
} from "~/db/schema";
import type { EntryStatus } from "~/db/words";

import type { Span } from "./works.filters";
import { MAX_SEARCH_RESULTS, searchWorkIds } from "./works.search";
import type { WorkSort } from "./works.view";

export interface WorkFilter {
  type?: WorkType;
  /** Slugs: a title has to have every one. */
  genres?: string[];
  years?: Span | null;
  /** Only titles in this person's catalog, with this status or rated in this span. */
  mine?: { userId: string; status?: EntryStatus; ratings?: Span | null };
}

const between = (value: SQL, [from, to]: Span): SQL =>
  and(
    sql`${value} is not null`,
    from === null ? undefined : sql`${value} >= ${from}`,
    to === null ? undefined : sql`${value} <= ${to}`,
  ) as SQL;

/**
 * What a filter asks of a title's facts, read from the copies kept beside its score: those rows
 * are a few bytes where a row of `works` is a page of text, and a filter reads many of them.
 */
function ofFacts({ genres, years }: WorkFilter): SQL | undefined {
  return and(
    genres?.length ? arrayContains(workPopularity.genres, genres) : undefined,
    years ? between(sql`${workPopularity.year}`, years) : undefined,
  );
}

/** What it asks of the person's own entry on the work. */
function ofMine({ mine }: WorkFilter): SQL | undefined {
  if (!mine) return undefined;
  return sql`exists (
    select 1 from ${entries}
    where ${entries.wikidataId} = ${works.wikidataId} and ${entries.userId} = ${mine.userId}
      and ${and(
        sql`true`,
        mine.status ? eq(entries.status, mine.status) : undefined,
        mine.ratings ? between(sql`${entries.rating}`, mine.ratings) : undefined,
      )})`;
}

export interface WorkPage {
  items: Work[];
  /** Whether a page follows this one. */
  more: boolean;
}

/**
 * One page of a list: best known first, or by year with the best known of each year first.
 * A page is reached by skipping the rows before it, which the index walks in order; the pages
 * offered are few (PAGES), so the walk stays short.
 * Works not scored yet (minutes, after they arrive) end the list by popularity and are left
 * out of the lists by year, as are works with no release date.
 */
export async function listWorkRows(
  filter: WorkFilter,
  { offset = 0, limit, sort = "popular" }: { offset?: number; limit: number; sort?: WorkSort },
): Promise<WorkPage> {
  const { year, score, workId } = workPopularity;
  const conditions: (SQL | undefined)[] = [];
  // The type is read beside the score, where the indexes for one type's lists have it.
  if (filter.type) conditions.push(eq(workPopularity.type, filter.type));
  conditions.push(ofFacts(filter), ofMine(filter));
  if (sort === "newest") conditions.push(lte(year, new Date().getUTCFullYear()));
  if (sort === "oldest") conditions.push(isNotNull(year));
  if (sort !== "popular") conditions.push(isNotNull(score));

  // Each order is written as its index is built ("desc nulls last"); without that the index
  // goes unused and every page sorts the whole table.
  const byScore = [sql`${score} desc nulls last`, workId];
  const order = {
    popular: byScore,
    newest: [sql`${year} desc nulls last`, ...byScore],
    oldest: [year, ...byScore],
  }[sort];
  const rows = await getDb()
    .select({ work: works })
    .from(workPopularity)
    .innerJoin(works, eq(works.id, workId))
    .where(and(...conditions))
    .orderBy(...order)
    .limit(limit + 1)
    .offset(offset);
  const page = rows.slice(0, limit);
  return { items: page.map((row) => row.work), more: rows.length > limit };
}

/**
 * One page of search results, best match first. Search finds at most MAX_SEARCH_RESULTS, so its
 * pages are cut from that one answer. By year, the same results are put in order of their
 * years, best match first within a year.
 */
export async function searchWorkRows(
  query: string,
  filter: WorkFilter,
  { offset = 0, limit, sort = "popular" }: { offset?: number; limit: number; sort?: WorkSort },
): Promise<WorkPage> {
  const db = getDb();
  // By best match the first page asks for one more than it shows, to know whether a second
  // follows; an order by year needs every result before it can be cut.
  const wanted = sort === "popular" ? offset + limit + 1 : MAX_SEARCH_RESULTS;
  const found = await searchWorkIds(db, query, {
    type: filter.type,
    facts: ofFacts(filter),
    works: ofMine(filter),
    limit: wanted,
  });
  if (found.length === 0) return { items: [], more: false };
  const cutPage = <T>(all: T[]): T[] => all.slice(offset, offset + limit);
  const more = found.length > offset + limit;
  const ids = sort === "popular" ? cutPage(found) : found;
  if (ids.length === 0) return { items: [], more: false };
  const rows = await db.select().from(works).where(inArray(works.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
  if (sort !== "popular") {
    // "2008-07-18" and "2008-01-01" are the same year; undated works go last either way.
    const yearOf = (work: Work) => work.releaseDate?.slice(0, 4);
    const dated = items.filter((work) => yearOf(work));
    const way = sort === "newest" ? -1 : 1;
    dated.sort((x, y) => way * Number(yearOf(x)) - way * Number(yearOf(y)));
    return { items: cutPage([...dated, ...items.filter((work) => !yearOf(work))]), more };
  }
  return { items, more };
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
   * "wikidata": a season item. "tvmaze": a season as TVmaze has it. "total": the series' episode
   * count shown as one run. "feed": a podcast's episodes, from its feed, as one run.
   */
  dataSource: string;
  /** Its episodes, or their names, are TVmaze's, whose license asks for a link where they show. */
  fromTvmaze: boolean;
}

/** What ends the id of a podcast's one run of episodes: "Q109943806-feed". */
const FEED_RUN = "-feed";
/** A season of TVmaze's: "Q128795805-s1". */
const TVMAZE_SEASON = /^(Q\d+)-s(\d+)$/;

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
  const [, series, number] = TVMAZE_SEASON.exec(seasonId) ?? [];
  if (series) return tvmazeEpisodesOf(series, Number(number));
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
  if (listed.length > 0) return listed;
  // Wikidata names none: TVmaze's names, when it has the season at the same length.
  const [season] = await getDb().select().from(seasons).where(eq(seasons.wikidataId, seasonId));
  if (!season) return [];
  const length = (await tvmazeSeasons(season.seriesWikidataId)).get(season.number);
  return length && length === (season.episodeCount ?? length)
    ? tvmazeEpisodesOf(season.seriesWikidataId, season.number)
    : [];
}

/**
 * The seasons of a series, in order. Wikidata has season items for a minority of series, and
 * episode counts on fewer still. Where they cannot say how many episodes there are, the seasons
 * are TVmaze's; where it has none either, the series' own episode count is offered as a single
 * run so progress can still be tracked.
 */
export async function seasonsOf(
  work: Pick<Work, "wikidataId" | "kind" | "episodeCount">,
): Promise<SeasonRow[]> {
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
        fromTvmaze: false,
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
  const tvmaze = await tvmazeSeasons(work.wikidataId);
  if (listed.some((season) => countOf(season) !== null)) {
    return listed.map((season) => {
      const length = tvmaze.get(season.number);
      const episodeCount = countOf(season) ?? length ?? null;
      return {
        id: season.wikidataId,
        seasonNumber: season.number,
        episodeCount,
        title: season.title,
        dataSource: "wikidata",
        fromTvmaze: !season.episodeItems && !!length && length === episodeCount,
      };
    });
  }
  if (tvmaze.size > 0) {
    return [...tvmaze].map(([seasonNumber, episodeCount]) => ({
      id: `${work.wikidataId}-s${seasonNumber}`,
      seasonNumber,
      episodeCount,
      title: null,
      dataSource: "tvmaze",
      fromTvmaze: true,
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
      fromTvmaze: false,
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
