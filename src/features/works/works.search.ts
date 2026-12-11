/**
 * Title search over `work_search`.
 *
 * Two steps, cheapest first:
 *   1. exact and prefix matches on btree indexes, which is what type-ahead needs most;
 *   2. trigram matches (typos, words from the middle of a title), only when step 1 found
 *      next to nothing.
 * Both read only the narrow search table; the caller joins the few resulting ids to `works`.
 *
 * Shorthand rows (abbreviations, collection names) match only a query equal to them, and rank
 * with prefix matches, never as an exact title.
 *
 * v1 ran word-similarity plus ILIKE over four columns on every keystroke and paged with OFFSET.
 */
import { type SQL, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import type { WorkKind } from "~/db/schema";
import { searchKey } from "~/lib/search";

type Db = ReturnType<typeof getDb>;

/** Below this length a query has no useful trigrams; prefix matching is all it gets. */
const MIN_FUZZY_LENGTH = 3;
/** Up to this many letters, matches are read in rank order from idx_work_search_firstN. */
const SHORT_PREFIX_LENGTH = 3;
/** With at least this many prefix matches, the fuzzy step is skipped. */
const ENOUGH_PREFIX_HITS = 8;
/** Matches pg_trgm.word_similarity_threshold set on the connection (src/db/index.ts). */
export const FUZZY_THRESHOLD = 0.5;
export const MAX_SEARCH_RESULTS = 100;

export interface SearchFilter {
  kind?: WorkKind;
  anime?: boolean;
  limit?: number;
}

/** Smallest string greater than every string starting with `prefix`. */
function prefixUpperBound(prefix: string): string {
  const points = Array.from(prefix);
  const last = points.pop() as string;
  return points.join("") + String.fromCodePoint((last.codePointAt(0) as number) + 1);
}

function filters({ kind, anime }: SearchFilter): SQL {
  const parts: SQL[] = [];
  if (kind) parts.push(sql`and kind = ${kind}`);
  if (anime !== undefined) parts.push(sql`and is_anime = ${anime}`);
  return sql.join(parts, sql` `);
}

/**
 * One to three letters match a large share of the table, so sorting every match is too slow.
 * Read the best-ranked matches straight off the (left(term, n), rank) index and stop early;
 * exact matches ("Up", "It") are fetched separately so a low rank cannot hide them.
 *
 * "nulls last" is not decoration: the indexes are declared that way, and Postgres will only
 * walk an index in order when the query asks for exactly the order the index has. Without it
 * every match is fetched and sorted (the benchmark's page count catches this).
 */
function shortPrefixQuery(key: string, length: number, filter: SearchFilter, limit: number): SQL {
  return sql`
    select work_id, rank, case when exact then 0 else 1 end as tier
    from (
      select distinct on (work_id) work_id, rank, exact
      from (
        (select work_id, false as exact, rank from work_search
         where left(term, ${sql.raw(String(length))}) = ${key} and not shorthand ${filters(filter)}
         order by rank desc nulls last limit ${limit * 4})
        union all
        (select work_id, not shorthand as exact, rank from work_search
         where term = ${key} ${filters(filter)}
         order by rank desc nulls last limit ${limit * 2})
      ) candidates
      order by work_id, exact desc, rank desc
    ) matches
    order by exact desc, rank desc, work_id
    limit ${limit}`;
}

function prefixQuery(key: string, filter: SearchFilter, limit: number): SQL {
  return sql`
    select work_id, rank, tier
    from (
      select work_id,
             min(case when term = ${key} and not shorthand then 0 else 1 end) as tier,
             max(rank) as rank
      from work_search
      where term ~>=~ ${key} and term ~<~ ${prefixUpperBound(key)}
        and (not shorthand or term = ${key}) ${filters(filter)}
      group by work_id
    ) matches
    order by tier, rank desc, work_id
    limit ${limit}`;
}

function fuzzyQuery(key: string, filter: SearchFilter, limit: number): SQL {
  return sql`
    select work_id, rank, similarity
    from (
      select work_id, max(word_similarity(${key}, term)) as similarity, max(rank) as rank
      from work_search
      where ${key} <% term and not shorthand ${filters(filter)}
      group by work_id
    ) matches
    order by similarity desc, rank desc, work_id
    limit ${limit}`;
}

/** Called with each statement a search runs, so the benchmark can inspect its query plan. */
export type SearchTrace = (step: "prefix" | "fuzzy", statement: SQL) => void;

/** Work ids matching `query`, best first. Empty when the query has nothing searchable. */
export async function searchWorkIds(
  db: Db,
  query: string,
  filter: SearchFilter = {},
  trace?: SearchTrace,
): Promise<string[]> {
  const key = searchKey(query).slice(0, 100);
  if (!key) return [];
  const limit = Math.min(filter.limit ?? 50, MAX_SEARCH_RESULTS);
  const length = Array.from(key).length;

  const prefixStatement =
    length <= SHORT_PREFIX_LENGTH
      ? shortPrefixQuery(key, length, filter, limit)
      : prefixQuery(key, filter, limit);
  trace?.("prefix", prefixStatement);
  const prefix = await db.execute<{ work_id: string; rank: number; tier: number }>(prefixStatement);
  const full = prefix.length >= limit;
  // Several words that already match the start of some titles: the user is still typing one of
  // them, and the trigram scan (the expensive step) would only add guesses.
  const midTitle = key.includes(" ") && prefix.length >= ENOUGH_PREFIX_HITS;
  if (full || midTitle || length < MIN_FUZZY_LENGTH) return prefix.map((row) => row.work_id);

  const fuzzyStatement = fuzzyQuery(key, filter, limit);
  trace?.("fuzzy", fuzzyStatement);
  const fuzzy = await db.execute<{ work_id: string; rank: number; similarity: number }>(
    fuzzyStatement,
  );
  return mergeMatches(prefix, fuzzy).slice(0, limit);
}

/**
 * Order: exact title, then titles that start with the query or contain it as whole words
 * (by rank, so "rings" puts The Lord of the Rings above obscure titles starting with "Rings"),
 * then near misses by similarity.
 */
export function mergeMatches(
  prefix: { work_id: string; rank: number; tier: number }[],
  fuzzy: { work_id: string; rank: number; similarity: number }[],
): string[] {
  const byRank = (a: { rank: number; work_id: string }, b: { rank: number; work_id: string }) =>
    b.rank - a.rank || (a.work_id < b.work_id ? -1 : 1);
  const seen = new Set(prefix.map((row) => row.work_id));
  const others = fuzzy.filter((row) => !seen.has(row.work_id));
  const wholeWords = others.filter((row) => Number(row.similarity) >= 0.999);
  const nearMisses = others.filter((row) => Number(row.similarity) < 0.999);
  return [
    ...prefix.filter((row) => Number(row.tier) === 0).sort(byRank),
    ...[...prefix.filter((row) => Number(row.tier) !== 0), ...wholeWords].sort(byRank),
    ...nearMisses,
  ].map((row) => row.work_id);
}

/** Every distinct search term for a work: its titles reduced with `searchKey`. */
export function searchTerms(titles: (string | null | undefined)[]): string[] {
  const terms = new Set<string>();
  for (const title of titles) {
    const key = title ? searchKey(title).slice(0, 200) : "";
    if (key) terms.add(key);
  }
  return [...terms];
}
