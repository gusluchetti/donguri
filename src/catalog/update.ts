/**
 * Keeping a loaded catalog current. Neither stage writes files: what changes between runs is
 * a few thousand items, fetched from the API and written straight to the database.
 *
 *   update     every 8 hours: items of an accepted type edited or created since the last run
 *   reconcile  nightly: works that are gone from Wikidata (deleted, merged away, or no longer
 *              of an accepted type), which an "edited since" query cannot see
 *   refresh    by hand, when the importer starts keeping something new: every stored work
 *              read again, best known first (--limit N for only the first N), or after a
 *              rule changes for a few works: --only Q1,Q2 reads just those again; after a
 *              type or a form joins rules.ts, --types Q1,Q2 reads every item that has it
 *   names      with each update and refresh: the names of the people, places, subjects and
 *              companies that works point at, for those not named yet
 *   episodes   with each update: how many episode items point at each season (for the seasons
 *              that do not state an episode count themselves), and the episodes' names,
 *              numbers and air dates for seasons whose list changed; and each season's
 *              MyAnimeList ids; run by itself or with reconcile, it refreshes every season
 */
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb } from "~/db";
import {
  collections,
  entities,
  episodes,
  importRuns,
  seasons,
  workEntities,
  works,
} from "~/db/schema";
import {
  apiStats,
  BATCH_SIZE,
  type FetchedBatch,
  getEntities,
  queryServiceTime,
  selectItems,
  sparql,
} from "./api";
import { type Change, diffItems, forgetOldChanges, recordChanges, storedItems } from "./changes";
import { type Classified, classify } from "./classify";
import { paths, readJsonl } from "./files";
import { chunks, Ingest, type Lookup } from "./ingest";
import { applyRedirects, finish, newTally, removeWorks, type Tally, upsertBatch } from "./load";
import { acceptedTypes, formsRead, MAX_TITLE_LENGTH, TITLE_LANGUAGES } from "./rules";
import { addNameWords } from "./search-words";
import type { Counts, StageOptions } from "./stages";
import { summariesStage } from "./summaries";

const ENTITY_PROPS = "info|labels|descriptions|aliases|claims|sitelinks";
/** Re-read this much before the cursor, so an edit made right at the boundary is never lost. */
const OVERLAP_MS = 10 * 60 * 1000;
/** Refuse to remove more than this share of the catalog in one reconcile without --force. */
export const MAX_REMOVAL_SHARE = 0.02;
/** A type list this much smaller than what we hold is a bad answer, not mass deletion. */
export const MIN_LIST_SHARE = 0.5;

export interface ApplyDeps {
  getEntities: (ids: string[], props: string) => Promise<FetchedBatch>;
  lookup?: Lookup;
}

export interface Applied extends Tally {
  requested: number;
  /** Ids Wikidata no longer has. */
  missing: number;
  /** Items that exist but no longer classify as a work. */
  rejected: number;
  /** Values that read differently now (see changes.ts). */
  changes: number;
}

/**
 * Bring the database in line with Wikidata for these ids, whatever happened to each: edited
 * or new (written), unchanged (skipped), merged (redirect recorded, entries moved), deleted or
 * no longer a work (removed). Every value that moved is recorded in `catalog_changes`.
 */
export async function applyChanges(ids: string[], deps: ApplyDeps): Promise<Applied> {
  const ingest = await Ingest.open({ dryRun: true, lookup: deps.lookup });
  const tally = newTally();
  let missing = 0;
  let rejected = 0;
  let changes = 0;
  for (const batch of chunks([...new Set(ids)], BATCH_SIZE)) {
    const result = await deps.getEntities(batch, ENTITY_PROPS);
    const accepted: Classified[] = [];
    const gone: string[] = [...result.missing];
    for (const entity of await ingest.add(result.entities)) {
      const outcome = classify(entity, ingest.refs);
      if (outcome.ok) accepted.push(outcome.item);
      else gone.push(outcome.wikidataId);
    }
    missing += result.missing.length;
    rejected += gone.length - result.missing.length;
    const touched = [...new Set([...batch, ...Object.values(result.redirects)])];
    const before = await storedItems(touched);
    await upsertBatch(accepted, tally);
    await removeWorks(gone, tally);
    await applyRedirects(
      Object.entries(result.redirects).map(([from, to]) => ({ from, to })),
      tally,
    );
    const moved = diffItems(before, await storedItems(touched), result.redirects);
    await recordChanges(moved);
    changes += moved.length;
  }
  return { ...tally, requested: new Set(ids).size, missing, rejected, changes };
}

/**
 * Where the last successful run of a stage left off, read from its recorded counts. Runs that
 * did not record the value (a --limit run) are passed over.
 */
async function lastCount(stage: string, key: string): Promise<string | null> {
  const [run] = await getDb()
    .select({ counts: importRuns.counts })
    .from(importRuns)
    .where(
      and(
        eq(importRuns.stage, stage),
        eq(importRuns.ok, true),
        sql`jsonb_exists(${importRuns.counts}, ${key})`,
      ),
    )
    .orderBy(desc(importRuns.startedAt))
    .limit(1);
  const value = run?.counts?.[key];
  return typeof value === "string" ? value : null;
}

/**
 * The moment to look for changes from: the end of the last update, or the date of the dump the
 * catalog was filled from. Null when neither exists (a catalog filled some other way).
 */
export async function updateCursor(): Promise<Date | null> {
  const from = (await lastCount("update", "until")) ?? (await lastCount("dump", "dumpModified"));
  return from ? new Date(from) : null;
}

export async function updateStage(options: StageOptions): Promise<Counts> {
  const cursor = options.since ? new Date(options.since) : await updateCursor();
  if (!cursor || Number.isNaN(cursor.getTime())) {
    throw new Error(
      "no earlier update or dump run to continue from; pass --since <ISO date> for the first run",
    );
  }
  // Ask the query service how current it is before asking what changed, so nothing that lands
  // in between is skipped: the next run starts from this moment.
  const until = await queryServiceTime();
  const since = new Date(cursor.getTime() - OVERLAP_MS).toISOString();
  options.log(`changes from ${since} to ${until.toISOString()}`);

  const ids = new Set<string>();
  // One type at a time: several in one query run out of time. The hint lets the service read the
  // dates off its index, instead of opening the date of every item of the type.
  for (const type of acceptedTypes()) {
    const found = await selectItems(`
      SELECT ?item WHERE {
        ?item wdt:P31 wd:${type} . ?item schema:dateModified ?modified .
        hint:Prior hint:rangeSafe true .
        FILTER(?modified > "${since}"^^xsd:dateTime)
      }`);
    for (const id of found) ids.add(id);
  }
  const todo = options.limit ? [...ids].slice(0, options.limit) : [...ids];
  options.log(`${todo.length} items changed`);

  await forgetOldChanges();
  const applied = await applyChanges(todo, { getEntities });
  const counts = await finish(applied);
  const listed = await episodesStage(options, "changed");
  const names = await namesStage(options);
  // New works, and works whose article was written since they were last asked about.
  const summarized = await summariesStage({ ...options, limit: SUMMARIES_PER_UPDATE });
  return {
    ...counts,
    named: names.named,
    summaries: summarized.summaries,
    seasonEpisodeCounts: listed.changed,
    episodes: listed.episodes,
    since,
    // A --limit run did not see everything, so it must not move the cursor.
    ...(options.limit ? {} : { until: until.toISOString() }),
    apiRequests: apiStats.requests,
    apiRetries: apiStats.retries,
  };
}

/** Enough for a day of new works; the first fill of a catalog is the `summaries` stage itself. */
const SUMMARIES_PER_UPDATE = 5000;

/**
 * Every item of these types. An update only sees what was edited since the last one, so after a
 * type joins rules.ts, this is how the items that already had it get in.
 */
export async function itemsOfTypes(types: string[], list = selectItems): Promise<string[]> {
  const accepted = new Set(acceptedTypes());
  const unknown = types.filter((type) => !accepted.has(type));
  if (unknown.length > 0) throw new Error(`not in rules.ts: ${unknown.join(", ")}`);
  const ids = new Set<string>();
  for (const type of types) {
    for (const id of await list(`SELECT ?item WHERE { ?item wdt:P31 wd:${type} }`)) ids.add(id);
  }
  return [...ids];
}

/** The same for --types, which also takes the forms the rules read: every item of that form. */
export async function itemsToRefresh(named: string[], list = selectItems): Promise<string[]> {
  const types = new Set(acceptedTypes());
  const forms = new Set(formsRead());
  const ids = new Set(
    await itemsOfTypes(
      named.filter((id) => types.has(id) || !forms.has(id)),
      list,
    ),
  );
  for (const form of named.filter((id) => forms.has(id))) {
    for (const id of await list(`SELECT ?item WHERE { ?item wdt:P7937 wd:${form} }`)) ids.add(id);
  }
  return [...ids];
}

export async function refreshStage(options: StageOptions): Promise<Counts> {
  const ids = options.only ?? (options.types && (await itemsToRefresh(options.types)));
  const todo =
    ids ??
    (
      await getDb()
        .select({ id: works.wikidataId })
        .from(works)
        .orderBy(desc(works.sitelinks), works.id)
        .limit(options.limit ?? 10_000_000)
    ).map((work) => work.id);
  options.log(`${todo.length} works to read`);
  const applied = await applyChanges(todo, { getEntities });
  const counts = await finish(applied);
  const names = await namesStage({ ...options, limit: undefined });
  return {
    ...counts,
    named: names.named,
    apiRequests: apiStats.requests,
    apiRetries: apiStats.retries,
  };
}

/**
 * Name the people, places, subjects and companies that works point at and that have no name
 * yet. Names are not refreshed once stored.
 */
export async function namesStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const unnamed = await db
    .selectDistinct({ id: workEntities.entityWikidataId })
    .from(workEntities)
    .leftJoin(entities, eq(entities.wikidataId, workEntities.entityWikidataId))
    .where(isNull(entities.wikidataId))
    .limit(options.limit ?? 10_000_000);
  options.log(`${unnamed.length} items to name`);
  let named = 0;
  for (const batch of chunks(
    unnamed.map((row) => row.id),
    BATCH_SIZE,
  )) {
    const result = await getEntities(batch, "labels");
    const byId = new Map(result.entities.map((entity) => [entity.id, entity]));
    const rows = batch.map((id) => {
      // A merged item answers under the id it was merged into.
      const labels = byId.get(result.redirects[id] ?? id)?.labels;
      const name =
        labels?.en?.value ??
        labels?.mul?.value ??
        TITLE_LANGUAGES.map((language) => labels?.[language]?.value).find(Boolean) ??
        null;
      return { wikidataId: id, name: name?.trim().slice(0, MAX_TITLE_LENGTH) || null };
    });
    named += rows.filter((row) => row.name).length;
    await db.insert(entities).values(rows).onConflictDoNothing();
    // A name is searchable from now on: it leads to the works its bearer made.
    await addNameWords(db, rows);
  }
  return { named, withoutName: unnamed.length - named };
}

/**
 * Which stored works to re-check: those in none of the current type lists. Throws when the
 * lists look wrong, because acting on a bad answer would empty the catalog.
 */
export function planReconcile(
  stored: string[],
  listed: Set<string>,
  options: { force?: boolean } = {},
): string[] {
  if (stored.length > 0 && listed.size < stored.length * MIN_LIST_SHARE) {
    throw new Error(
      `the query service listed ${listed.size} items but the catalog holds ${stored.length}; ` +
        "refusing to act on what looks like an incomplete answer",
    );
  }
  const gone = stored.filter((id) => !listed.has(id));
  if (!options.force && gone.length > stored.length * MAX_REMOVAL_SHARE) {
    throw new Error(
      `${gone.length} of ${stored.length} works are no longer listed, more than ` +
        `${MAX_REMOVAL_SHARE * 100}%; check the cause, then run again with --force`,
    );
  }
  return gone;
}

export async function reconcileStage(options: StageOptions): Promise<Counts> {
  const listed = new Set(await itemsOfTypes(acceptedTypes()));
  const db = getDb();
  const stored = [
    ...(await db.select({ id: works.wikidataId }).from(works)),
    ...(await db.select({ id: seasons.wikidataId }).from(seasons)),
    ...(await db.select({ id: collections.wikidataId }).from(collections)),
  ].map((row) => row.id);
  const gone = planReconcile(stored, listed, { force: options.force });
  options.log(`${gone.length} of ${stored.length} works are no longer listed; checking each`);

  // Each is fetched and judged on its own data: a merge becomes a redirect, a deletion or a
  // changed type a removal, and an item the list merely lagged on is left as it is.
  const applied = await applyChanges(options.limit ? gone.slice(0, options.limit) : gone, {
    getEntities,
  });
  const counts = await finish(applied);
  // Nightly is also when every season's episode list is read again: a renamed episode changes
  // no count, so the 8-hourly pass cannot see it.
  const refreshed = await episodesStage(options);
  return {
    ...counts,
    listed: listed.size,
    stored: stored.length,
    episodes: refreshed.episodes,
    apiRequests: apiStats.requests,
  };
}

/** Set each season's count of episode items; `counted` maps season id -> count. */
export async function applyEpisodeItems(counted: Map<string, number>): Promise<number> {
  const db = getDb();
  let changed = 0;
  const all = [...counted];
  for (const batch of chunks(all, 2000)) {
    const values = sql.join(
      batch.map(([id, n]) => sql`(${id}, ${n}::int)`),
      sql`, `,
    );
    const rows = await db.execute(sql`
      update ${seasons} s set episode_items = v.n
      from (values ${values}) as v(id, n)
      where s.wikidata_id = v.id and s.episode_items is distinct from v.n
      returning s.wikidata_id`);
    changed += rows.length;
  }
  // Seasons whose episode items are gone.
  const holding = await db
    .select({ id: seasons.wikidataId })
    .from(seasons)
    .where(isNotNull(seasons.episodeItems));
  const stale = holding.map((row) => row.id).filter((id) => !counted.has(id));
  for (const batch of chunks(stale, 2000)) {
    await db.update(seasons).set({ episodeItems: null }).where(inArray(seasons.wikidataId, batch));
  }
  return changed + stale.length;
}

/** Set each season's MyAnimeList ids; `listed` maps season id -> ids. */
export async function applyMalIds(listed: Map<string, string[]>): Promise<number> {
  const db = getDb();
  const held = await db
    .select({
      id: seasons.wikidataId,
      series: seasons.seriesWikidataId,
      number: seasons.number,
      malIds: seasons.malIds,
    })
    .from(seasons)
    .where(sql`${seasons.malIds} <> '{}' or ${inArray(seasons.wikidataId, [...listed.keys()])}`);
  const changed = held.filter(({ id, malIds }) => (listed.get(id) ?? []).join() !== malIds.join());
  for (const { id } of changed) {
    await db
      .update(seasons)
      .set({ malIds: listed.get(id) ?? [] })
      .where(eq(seasons.wikidataId, id));
  }
  await recordChanges(
    changed.map(({ id, series, number, malIds }) => ({
      wikidataId: series,
      part: `season ${number}`,
      field: "mal",
      before: malIds.filter((malId) => !listed.get(id)?.includes(malId)),
      after: (listed.get(id) ?? []).filter((malId) => !malIds.includes(malId)),
    })),
  );
  return changed.length;
}

/** The MyAnimeList ids of every item that has one, seasons among them. */
async function fetchMalIds(): Promise<Map<string, string[]>> {
  const listed = new Map<string, string[]>();
  for (const row of await sparql("SELECT ?item ?id WHERE { ?item wdt:P4086 ?id } ORDER BY ?id")) {
    const id = qid(row.item);
    if (/^\d+$/.test(row.id ?? "")) listed.set(id, [...(listed.get(id) ?? []), row.id]);
  }
  if (listed.size < 1000) throw new Error(`only ${listed.size} items with a MyAnimeList id listed`);
  return listed;
}

export interface EpisodeRow {
  wikidataId: string;
  seasonWikidataId: string;
  number: number | null;
  title: string | null;
  airDate: string | null;
}

const qid = (uri: string | undefined) => uri?.split("/").pop() ?? "";

/**
 * A date as far as Wikidata knows it: "2008", "2008-02" or "2008-02-17" (precision 9, 10, 11).
 * Nothing is made up for the unknown part, so a year stays a year on screen.
 */
function airDate(time: string | undefined, precision: string | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(time ?? "");
  const known = Number.parseInt(precision ?? "11", 10);
  if (!match || known < 9) return null;
  if (known === 9) return match[1];
  return known === 10 ? `${match[1]}-${match[2]}` : match[0];
}

/** The earlier of two such dates; of a date and a finer one inside it, the finer. */
function earlier(a: string, b: string): string {
  if (a.startsWith(b)) return a;
  if (b.startsWith(a)) return b;
  return a < b ? a : b;
}

/**
 * One row per episode from the query's answer, which repeats an episode for each label and
 * date it has: the English name wins over the language-neutral one, the earliest date is the
 * first airing, and a number that is not a plain number ("12a", "5-6") is left out.
 */
export function episodeRows(answer: Record<string, string>[]): EpisodeRow[] {
  const byId = new Map<string, EpisodeRow & { lang?: string }>();
  for (const row of answer) {
    const wikidataId = qid(row.episode);
    const seasonWikidataId = qid(row.season);
    if (!/^Q\d+$/.test(wikidataId) || !/^Q\d+$/.test(seasonWikidataId)) continue;
    const kept = byId.get(wikidataId) ?? {
      wikidataId,
      seasonWikidataId,
      number: null,
      title: null,
      airDate: null,
    };
    if (kept.number === null && /^\d{1,4}$/.test(row.number ?? "")) {
      kept.number = Number.parseInt(row.number, 10);
    }
    if (row.title && (kept.title === null || (row.lang === "en" && kept.lang !== "en"))) {
      kept.title = row.title.slice(0, 300);
      kept.lang = row.lang;
    }
    const aired = airDate(row.date, row.precision);
    if (aired) kept.airDate = kept.airDate === null ? aired : earlier(kept.airDate, aired);
    byId.set(wikidataId, kept);
  }
  return [...byId.values()].map(({ lang: _lang, ...row }) => row);
}

/** Episodes as the change log tells them; one without a number is shown nowhere, so not here. */
function episodeItems(
  rows: EpisodeRow[],
  seasonOf: Map<string, { series: string; number: number }>,
) {
  return new Map(
    rows.flatMap((row) => {
      const season = seasonOf.get(row.seasonWikidataId);
      if (!season || row.number === null) return [];
      const item = {
        wikidataId: season.series,
        part: `S${season.number}E${row.number}`,
        name: row.title ?? `Episode ${row.number}`,
        values: { title: row.title, air_date: row.airDate },
      };
      return [[row.wikidataId, item] as const];
    }),
  );
}

/** What replacing these seasons' episodes with `rows` changes. */
async function episodeChanges(seasonIds: string[], rows: EpisodeRow[]): Promise<Change[]> {
  const db = getDb();
  const [stored, held] = await Promise.all([
    db.select().from(episodes).where(inArray(episodes.seasonWikidataId, seasonIds)),
    db
      .select({ id: seasons.wikidataId, series: seasons.seriesWikidataId, number: seasons.number })
      .from(seasons)
      .where(inArray(seasons.wikidataId, seasonIds)),
  ]);
  const seasonOf = new Map(held.map((season) => [season.id, season]));
  return diffItems(episodeItems(stored, seasonOf), episodeItems(rows, seasonOf));
}

/** Make these seasons' stored episodes exactly `rows`. */
export async function replaceEpisodes(seasonIds: string[], rows: EpisodeRow[]): Promise<void> {
  // An episode listed under two seasons, or read twice when a batch was read in halves, keeps
  // the last one read. Postgres refuses one insert that names the same episode twice.
  const once = [...new Map(rows.map((row) => [row.wikidataId, row])).values()];
  await getDb().transaction(async (tx) => {
    await tx.delete(episodes).where(inArray(episodes.seasonWikidataId, seasonIds));
    for (const batch of chunks(once, 5000)) {
      await tx
        .insert(episodes)
        .values(batch)
        .onConflictDoUpdate({
          target: episodes.wikidataId,
          set: {
            seasonWikidataId: sql`excluded.season_wikidata_id`,
            number: sql`excluded.number`,
            title: sql`excluded.title`,
            airDate: sql`excluded.air_date`,
          },
        });
    }
  });
}

/** Load the checked-in episodes of the seed catalog's best-known series. No network needed. */
export async function seedEpisodes(options: StageOptions): Promise<Counts> {
  const rows = readJsonl<EpisodeRow>(paths.seedEpisodes);
  const seasonIds = [...new Set(rows.map((row) => row.seasonWikidataId))];
  await replaceEpisodes(seasonIds, rows);
  options.log(`loaded ${rows.length} episodes of ${seasonIds.length} seasons`);
  return { episodes: rows.length, seasonsWithEpisodes: seasonIds.length };
}

/** Seasons per query: a few thousand episodes, answered in a second or two. */
const SEASONS_PER_QUERY = 200;

/**
 * Read a batch; when that fails, read each half on its own, down to single items. One slow
 * item then costs a few extra requests instead of the whole run.
 */
export async function readHalving<T, R>(
  items: T[],
  read: (items: T[]) => Promise<R[]>,
): Promise<R[]> {
  try {
    return await read(items);
  } catch (error) {
    if (items.length < 2) throw error;
    const half = Math.ceil(items.length / 2);
    return [
      ...(await readHalving(items.slice(0, half), read)),
      ...(await readHalving(items.slice(half), read)),
    ];
  }
}

/** A batch cut short is asked for once: readHalving then reads smaller ones, down to a season. */
async function fetchEpisodes(seasonIds: string[]): Promise<EpisodeRow[]> {
  return episodeRows(
    await sparql(
      `
      SELECT ?episode ?season ?number ?title ?lang ?date ?precision WHERE {
        VALUES ?season { ${seasonIds.map((id) => `wd:${id}`).join(" ")} }
        ?episode p:P4908 ?link . ?link ps:P4908 ?season .
        OPTIONAL { ?link pq:P1545 ?number }
        OPTIONAL {
          ?episode rdfs:label ?title . FILTER(LANG(?title) IN ("en", "mul"))
          BIND(LANG(?title) AS ?lang)
        }
        OPTIONAL {
          ?episode p:P577/psv:P577 ?aired .
          ?aired wikibase:timeValue ?date ; wikibase:timePrecision ?precision .
        }
      }`,
      seasonIds.length > 1 ? 1 : undefined,
    ),
  );
}

/**
 * Wikidata has an item for each of some 190,000 episodes, each naming its season. Counting them
 * (one query, a few seconds) gives an episode count to thousands of seasons that state none.
 * Their names, numbers and air dates are then read for the seasons held here: all of them, or
 * with `scope` "changed" only those whose stored list no longer has as many as Wikidata.
 */
export async function episodesStage(
  options: StageOptions,
  scope: "all" | "changed" = "all",
): Promise<Counts & { changed: number; episodes: number }> {
  const rows = await sparql(
    "SELECT ?season (COUNT(DISTINCT ?episode) AS ?n) WHERE { ?episode wdt:P4908 ?season } GROUP BY ?season",
  );
  const counted = new Map<string, number>();
  for (const row of rows) {
    const id = row.season?.split("/").pop() ?? "";
    const n = Number.parseInt(row.n ?? "", 10);
    if (/^Q\d+$/.test(id) && n > 0) counted.set(id, n);
  }
  // A short answer is a failed query, not a purge of Wikidata's episodes.
  if (counted.size < 1000) throw new Error(`only ${counted.size} seasons with episodes listed`);
  const changed = await applyEpisodeItems(counted);
  options.log(`${counted.size} seasons have episode items; ${changed} counts changed here`);
  const malIds = await applyMalIds(await fetchMalIds());

  const db = getDb();
  const stored = new Map(
    (
      await db
        .select({ id: episodes.seasonWikidataId, n: sql<number>`count(*)::int` })
        .from(episodes)
        .groupBy(episodes.seasonWikidataId)
    ).map((row) => [row.id, row.n]),
  );
  const held = (await db.select({ id: seasons.wikidataId }).from(seasons)).map((row) => row.id);
  const wanted = held
    .filter((id) => counted.has(id) || stored.has(id))
    .filter((id) => scope === "all" || stored.get(id) !== counted.get(id))
    .slice(0, options.limit);
  let written = 0;
  for (const batch of chunks(wanted, SEASONS_PER_QUERY)) {
    const rows = await readHalving(batch, fetchEpisodes);
    const moved = await episodeChanges(batch, rows);
    await replaceEpisodes(batch, rows);
    await recordChanges(moved);
    written += rows.length;
  }
  options.log(`${written} episodes read for ${wanted.length} seasons`);
  return {
    seasonsWithEpisodeItems: counted.size,
    changed,
    malIds,
    seasonsRead: wanted.length,
    episodes: written,
  };
}
