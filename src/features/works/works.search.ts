/**
 * Title search over `work_search`.
 *
 * Three steps, cheapest first:
 *   1. exact and prefix matches on btree indexes, which is what type-ahead needs most;
 *   2. titles with the typed word after their first, and works by somebody of that name
 *      ("nolan", "tame impala"), from `work_search_words`;
 *   3. trigram matches (typos, a phrase from the middle of a title), and the works of people
 *      whose name is nearly what was typed, only when the steps before found next to nothing.
 * All read only the narrow search tables; the caller joins the few resulting ids to `works`.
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

/**
 * The search tables with their first columns named by place: the next release renames "kind"
 * while this version is still serving, and these reads must not notice. It goes with that release.
 */
const SEARCH = sql.raw("work_search as work_search (work_id, term, kind)");
const WORDS = sql.raw("work_search_words as work_search_words (work_id, word, kind)");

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
  /** A condition on the work itself, over `works`: genres, years, a person's own. */
  works?: SQL;
  limit?: number;
}

/** Smallest string greater than every string starting with `prefix`. */
function prefixUpperBound(prefix: string): string {
  const points = Array.from(prefix);
  const last = points.pop() as string;
  return points.join("") + String.fromCodePoint((last.codePointAt(0) as number) + 1);
}

function filters({ kind, anime, works }: SearchFilter): SQL {
  const parts: SQL[] = [];
  if (kind) parts.push(sql`and kind = ${kind}`);
  if (anime !== undefined) parts.push(sql`and is_anime = ${anime}`);
  if (works)
    parts.push(sql`and exists (select 1 from works where works.id = work_id and ${works})`);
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
        (select work_id, false as exact, rank from ${SEARCH}
         where left(term, ${sql.raw(String(length))}) = ${key} and not shorthand ${filters(filter)}
         order by rank desc nulls last limit ${limit * 4})
        union all
        (select work_id, not shorthand as exact, rank from ${SEARCH}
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
      from ${SEARCH}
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
      from ${SEARCH}
      where ${key} <% term and not shorthand ${filters(filter)}
      group by work_id
    ) matches
    order by similarity desc, rank desc, work_id
    limit ${limit}`;
}

/**
 * Titles with the typed word after their first word, and works by somebody whose name is what
 * was typed or has it as a word, best known first.
 */
function wordQuery(key: string, filter: SearchFilter, limit: number): SQL {
  return sql`
    select work_id, rank from ${WORDS}
    where word = ${key} ${filters(filter)}
    order by rank desc nulls last
    limit ${limit}`;
}

/**
 * Whose name finds a work. The people who made it are found by any word of their name
 * ("nolan"); the people in it only by their whole name ("tom hanks"). A film has dozens of
 * actors: by single words they would bury the titles the word was typed for, "tom" leading
 * with every film that has a Tom in it.
 */
const MAKER_ROLES = ["director", "creator", "author", "illustrator", "performer", "host"];
const CAST_ROLES = ["cast", "voice"];
export const NAMED_ROLES = [...MAKER_ROLES, ...CAST_ROLES];
const roleList = (roles: string[]) => sql.raw(roles.map((role) => `'${role}'`).join(", "));
const NAMED_ROLES_SQL = roleList(NAMED_ROLES);
/** Names sent to the database in one statement. */
const NAMES_PER_STATEMENT = 5000;

function among(workIds: string[]): SQL {
  return sql`(${sql.join(
    workIds.map((id) => sql`${id}`),
    sql`, `,
  )})`;
}

/**
 * Add the word rows that lead from these people's names to their works: one for the whole
 * name ("tame impala") and, for the people who made the work, one for each word of it ("nolan").
 * With `workIds`, only for those
 * works. Call it when a person is first named, and after a work's links to people are written.
 */
export async function addNameWords(
  db: Pick<Db, "execute">,
  people: { wikidataId: string; name: string | null }[],
  workIds?: string[],
): Promise<void> {
  const named = people
    .map((person) => ({ id: person.wikidataId, key: searchKey(person.name ?? "").slice(0, 200) }))
    .filter((person) => person.key && /^Q\d+$/.test(person.id));
  for (let at = 0; at < named.length; at += NAMES_PER_STATEMENT) {
    const batch = named.slice(at, at + NAMES_PER_STATEMENT);
    // Two text[] parameters, however many names: the arrays are written out as literals.
    const ids = `{${batch.map((person) => person.id).join(",")}}`;
    const keys = `{${batch.map((person) => `"${person.key}"`).join(",")}}`;
    // The name as typed queries are compared with it, kept for whoever has a role that counts.
    await db.execute(sql`
      update entities p set search_key = n.key
      from unnest(${ids}::text[], ${keys}::text[]) as n(entity_id, key)
      where p.wikidata_id = n.entity_id and p.search_key is distinct from n.key
        and exists (
          select 1 from work_entities e
          where e.entity_wikidata_id = n.entity_id and e.role in (${NAMED_ROLES_SQL}))`);
    await db.execute(sql`
      insert into work_search_words (work_id, word, kind, is_anime, rank)
      select distinct on (w.id, t.word) w.id, t.word, w.kind, w.is_anime,
             coalesce((select max(s.rank) from work_search s where s.work_id = w.id), 0)
      from unnest(${ids}::text[], ${keys}::text[]) as n(entity_id, key)
      join work_entities e
        on e.entity_wikidata_id = n.entity_id and e.role in (${NAMED_ROLES_SQL})
      join works w on w.wikidata_id = e.work_wikidata_id
      cross join lateral (
        select n.key as word
        union
        select part from unnest(string_to_array(n.key, ' ')) as part
        where e.role in (${roleList(MAKER_ROLES)})
      ) t
      where char_length(t.word) >= ${sql.raw(String(MIN_FUZZY_LENGTH))}
        ${workIds ? sql`and w.id in ${among(workIds)}` : sql``}
      order by w.id, t.word
      on conflict do nothing`);
  }
}

/** A name shorter than this is not set right: too few letters to tell names apart. */
const MIN_NAME_LENGTH = 5;
/** How many names a slip may be read as. */
const NAMES_TRIED = 3;

/**
 * The works of the people whose name is nearly what was typed: a slip ("ton hanks") or a name
 * not yet finished ("tame imp"). The few nearest names are found in `entities`, a small table,
 * and each leads to its works by the same lookup as a name typed right.
 */
function nearNameQuery(key: string, filter: SearchFilter, limit: number): SQL {
  return sql`
    select w.work_id, w.rank, n.similarity
    from (
      select search_key, max(similarity(search_key, ${key})) as similarity
      from entities
      where search_key % ${key}
      group by search_key
      order by similarity desc, search_key
      limit ${NAMES_TRIED}
    ) n
    cross join lateral (
      select work_id, rank from ${WORDS}
      where word = n.search_key ${filters(filter)}
      order by rank desc nulls last
      limit ${limit}
    ) w
    order by n.similarity desc, w.rank desc, w.work_id
    limit ${limit}`;
}

/**
 * Write again the word rows of some works, or of every work: from their search rows, and from
 * the names of the people they are by. Call it after a work's search rows and its links to
 * people are written.
 */
export async function refreshSearchWords(
  db: Pick<Db, "execute">,
  workIds: string[] | "all",
): Promise<void> {
  if (workIds !== "all" && workIds.length === 0) return;
  const these = workIds === "all" ? sql`true` : sql`work_id in ${among(workIds)}`;
  // Every row at once is emptied, not deleted: nothing is left behind for the table to carry.
  await db.execute(
    workIds === "all"
      ? sql`truncate work_search_words`
      : sql`delete from work_search_words where ${these}`,
  );
  await db.execute(sql`
    insert into work_search_words (work_id, word, kind, is_anime, rank)
    select distinct on (s.work_id, t.word) s.work_id, t.word, s.kind, s.is_anime, s.rank
    from work_search s, unnest(string_to_array(s.term, ' ')) with ordinality as t(word, place)
    where not s.shorthand and t.place > 1
      and char_length(t.word) >= ${sql.raw(String(MIN_FUZZY_LENGTH))} and ${these}
    order by s.work_id, t.word`);
  const people = await db.execute<{ wikidataId: string; name: string | null }>(sql`
    select n.wikidata_id as "wikidataId", n.name from entities n
    where n.name is not null and exists (
      select 1 from work_entities e ${workIds === "all" ? sql`` : sql`join works w on w.wikidata_id = e.work_wikidata_id`}
      where e.entity_wikidata_id = n.wikidata_id and e.role in (${NAMED_ROLES_SQL})
        ${workIds === "all" ? sql`` : sql`and w.id in ${among(workIds)}`})`);
  await addNameWords(db, [...people], workIds === "all" ? undefined : workIds);
}

/** Called with each statement a search runs, so the benchmark can inspect its query plan. */
export type SearchTrace = (step: "prefix" | "word" | "fuzzy" | "name", statement: SQL) => void;

/**
 * Of the works with a title equal to the query, those whose own title it is. The others have it
 * as one of their other names: The Return is also "Return", and is not what "return" is for.
 */
async function ownTitles(db: Db, key: string, workIds: string[]): Promise<Set<string>> {
  if (workIds.length === 0) return new Set();
  const rows = await db.execute<{ id: string; title: string }>(
    sql`select id, title from works where id in ${among(workIds)}`,
  );
  return new Set(rows.filter((row) => searchKey(row.title) === key).map((row) => row.id));
}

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
  const starts = await db.execute<{ work_id: string; rank: number; tier: number }>(prefixStatement);
  if (length < MIN_FUZZY_LENGTH) return starts.map((row) => row.work_id);
  const exact = starts.filter((row) => Number(row.tier) === 0).map((row) => row.work_id);
  const own = await ownTitles(db, key, exact);
  const prefix = starts.map((row) => ({ ...row, tier: own.has(row.work_id) ? 0 : 1 }));

  // The titles that have the typed word after their first, and the works somebody of that name
  // made or is in, by a plain lookup. Several typed words can only be a whole name.
  const several = key.includes(" ");
  const wordStatement = wordQuery(key, filter, limit);
  trace?.("word", wordStatement);
  const found = await db.execute<{ work_id: string; rank: number }>(wordStatement);
  const words = found.map((row) => ({ ...row, similarity: 1 }));
  const hits = new Set([...prefix, ...words].map((row) => row.work_id)).size;
  // Enough already: the user is still typing, or the word is a real one, and the trigram scan
  // (the expensive step) would only add guesses.
  if (hits >= (several || words.length > 0 ? ENOUGH_PREFIX_HITS : limit)) {
    return mergeMatches(prefix, words).slice(0, limit);
  }

  // Near misses: titles typed with a slip, and names typed with one, asked for together.
  type Near = { work_id: string; rank: number; similarity: number };
  const fuzzyStatement = fuzzyQuery(key, filter, limit);
  trace?.("fuzzy", fuzzyStatement);
  const nameStatement = length >= MIN_NAME_LENGTH ? nearNameQuery(key, filter, limit) : null;
  if (nameStatement) trace?.("name", nameStatement);
  const [fuzzy, names] = await Promise.all([
    db.execute<Near>(fuzzyStatement),
    nameStatement ? db.execute<Near>(nameStatement) : [],
  ]);
  const known = new Set(words.map((row) => row.work_id));
  const near = new Map<string, Near>();
  for (const row of [...fuzzy, ...names]) {
    const best = near.get(row.work_id);
    // A name matched as a whole is no whole word of a title: it stays a near miss.
    const similarity = Math.min(Number(row.similarity), 0.99);
    if (!known.has(row.work_id) && (!best || similarity > best.similarity)) {
      near.set(row.work_id, { ...row, similarity });
    }
  }
  const nearest = [...near.values()].sort(
    (a, b) => b.similarity - a.similarity || Number(b.rank) - Number(a.rank),
  );
  return mergeMatches(prefix, [...words, ...nearest]).slice(0, limit);
}

/**
 * How far an exact title is moved up among the others: seven thousandths of the whole scale
 * of ranks. So an exact title leads unless a title holding the words is clearly better known.
 */
export const EXACT_LEAD = 7_000_000;

/**
 * Order: exact titles (tier 0) and titles that start with the query or contain it as whole words, by
 * rank, an exact title counting as a little better known than it is. So "it" leads with It,
 * and "rings" with The Lord of the Rings, above titles that are only "Rings" and little known.
 * Then near misses by similarity.
 */
export function mergeMatches(
  prefix: { work_id: string; rank: number; tier: number }[],
  fuzzy: { work_id: string; rank: number; similarity: number }[],
): string[] {
  type Placed = { rank: number; work_id: string; lead: number };
  const byRank = (a: Placed, b: Placed) =>
    b.rank + b.lead - (a.rank + a.lead) || b.lead - a.lead || (a.work_id < b.work_id ? -1 : 1);
  const seen = new Set(prefix.map((row) => row.work_id));
  const others = fuzzy.filter((row) => !seen.has(row.work_id));
  const wholeWords = others.filter((row) => Number(row.similarity) >= 0.999);
  const nearMisses = others.filter((row) => Number(row.similarity) < 0.999);
  const placed: Placed[] = [
    ...prefix.map((row) => ({
      work_id: row.work_id,
      rank: Number(row.rank),
      lead: Number(row.tier) === 0 ? EXACT_LEAD : 0,
    })),
    ...wholeWords.map((row) => ({ work_id: row.work_id, rank: Number(row.rank), lead: 0 })),
  ];
  return [...placed.sort(byRank), ...nearMisses].map((row) => row.work_id);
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
