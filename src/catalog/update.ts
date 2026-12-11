/**
 * Keeping a loaded catalog current. Neither stage writes files: what changes between runs is
 * a few thousand items, fetched from the API and written straight to the database.
 *
 *   update     every 8 hours: items of an accepted type edited or created since the last run
 *   reconcile  nightly: works that are gone from Wikidata (deleted, merged away, or no longer
 *              of an accepted type), which an "edited since" query cannot see
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns, seasons, works } from "~/db/schema";
import {
  apiStats,
  BATCH_SIZE,
  type FetchedBatch,
  getEntities,
  queryServiceTime,
  selectItems,
} from "./api";
import { type Classified, classify } from "./classify";
import { chunks, Ingest, type Lookup } from "./ingest";
import { applyRedirects, finish, newTally, removeWorks, type Tally, upsertBatch } from "./load";
import { acceptedTypes } from "./rules";
import type { Counts, StageOptions } from "./stages";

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
}

/**
 * Bring the database in line with Wikidata for these ids, whatever happened to each: edited
 * or new (written), unchanged (skipped), merged (redirect recorded, entries moved), deleted or
 * no longer a work (removed).
 */
export async function applyChanges(ids: string[], deps: ApplyDeps): Promise<Applied> {
  const ingest = await Ingest.open({ dryRun: true, lookup: deps.lookup });
  const tally = newTally();
  let missing = 0;
  let rejected = 0;
  for (const batch of chunks([...new Set(ids)], BATCH_SIZE)) {
    const result = await deps.getEntities(batch, ENTITY_PROPS);
    const accepted: Classified[] = [];
    const gone: string[] = [...result.missing];
    for (const entity of await ingest.add(result.entities)) {
      const outcome = classify(entity, ingest.refs);
      if (outcome.ok) accepted.push("season" in outcome ? outcome.season : outcome.work);
      else gone.push(outcome.wikidataId);
    }
    missing += result.missing.length;
    rejected += gone.length - result.missing.length;
    await upsertBatch(accepted, tally);
    await removeWorks(gone, tally);
    await applyRedirects(
      Object.entries(result.redirects).map(([from, to]) => ({ from, to })),
      tally,
    );
  }
  return { ...tally, requested: new Set(ids).size, missing, rejected };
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
  for (const type of acceptedTypes()) {
    const found = await selectItems(`
      SELECT ?item WHERE {
        ?item wdt:P31 wd:${type} ; schema:dateModified ?modified .
        FILTER(?modified > "${since}"^^xsd:dateTime)
      }`);
    for (const id of found) ids.add(id);
  }
  const todo = options.limit ? [...ids].slice(0, options.limit) : [...ids];
  options.log(`${todo.length} items changed`);

  const applied = await applyChanges(todo, { getEntities });
  const counts = await finish(applied);
  return {
    ...counts,
    since,
    // A --limit run did not see everything, so it must not move the cursor.
    ...(options.limit ? {} : { until: until.toISOString() }),
    apiRequests: apiStats.requests,
    apiRetries: apiStats.retries,
  };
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
  const listed = new Set<string>();
  for (const type of acceptedTypes()) {
    for (const id of await selectItems(`SELECT ?item WHERE { ?item wdt:P31 wd:${type} }`)) {
      listed.add(id);
    }
  }
  const db = getDb();
  const stored = [
    ...(await db.select({ id: works.wikidataId }).from(works)),
    ...(await db.select({ id: seasons.wikidataId }).from(seasons)),
  ].map((row) => row.id);
  const gone = planReconcile(stored, listed, { force: options.force });
  options.log(`${gone.length} of ${stored.length} works are no longer listed; checking each`);

  // Each is fetched and judged on its own data: a merge becomes a redirect, a deletion or a
  // changed type a removal, and an item the list merely lagged on is left as it is.
  const applied = await applyChanges(options.limit ? gone.slice(0, options.limit) : gone, {
    getEntities,
  });
  const counts = await finish(applied);
  return { ...counts, listed: listed.size, stored: stored.length, apiRequests: apiStats.requests };
}
