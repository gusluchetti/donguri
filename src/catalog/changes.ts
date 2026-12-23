/**
 * What the catalog's updates change, value by value: one row in `catalog_changes` for each
 * field of a title that reads differently afterward, with what it was and what it is.
 *
 * Whoever writes reads the items from the database before and after (`storedItems`) and hands
 * both to `recordChanges`, so the log says what the database holds, not what was asked for.
 * The update, reconcile and refresh stages are logged; filling a catalog (load, seed) is not.
 *
 * Read it with `catalog changes`; the report email shows the best-known titles in it.
 */
import { and, desc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb } from "~/db";
import {
  catalogChanges,
  collectionMembers,
  collections,
  ENTITY_ROLES,
  entities,
  RELATION_KINDS,
  seasons,
  workEntities,
  workExternalIds,
  workPopularity,
  workRelations,
  works,
  workTitles,
} from "~/db/schema";
import type { DatePrecision } from "~/lib/partial-date";
import { chunks } from "./ingest";

export type Value = string | number | boolean | null;
type Values = Record<string, Value | string[]>;

export interface Item {
  /** The title its changes are filed under: a season's are its series'. */
  wikidataId: string;
  /** "season 3" or "S3E5"; null for the title itself. */
  part: string | null;
  name: string;
  values: Values;
}

export interface Change {
  wikidataId: string;
  part: string | null;
  field: string;
  /** For a list, only what left it and what joined it. */
  before: Value | string[];
  after: Value | string[];
}

const KEEP_DAYS = 90;
const WIKIPEDIA_PAGES = "wikipedia_pages";
const COLLECTIONS = "collections";

/** A date as far as it is known: "2008", "2008-02" or "2008-02-17". */
const written = (date: string | null, precision: DatePrecision | null) =>
  date?.slice(0, precision === "year" ? 4 : precision === "month" ? 7 : 10) ?? null;

function group<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) out.set(key(row), [...(out.get(key(row)) ?? []), row]);
  return out;
}

/** These works, seasons and collections as they stand, by their own Wikidata id. */
export async function storedItems(ids: string[]): Promise<Map<string, Item>> {
  const db = getDb();
  const out = new Map<string, Item>();
  if (ids.length === 0) return out;
  const [held, names, externalIds, members, relations, people, heldSeasons, groups] =
    await Promise.all([
      db.select().from(works).where(inArray(works.wikidataId, ids)),
      db
        .select({ of: works.wikidataId, language: workTitles.language, title: workTitles.title })
        .from(workTitles)
        .innerJoin(works, eq(works.id, workTitles.workId))
        .where(inArray(works.wikidataId, ids)),
      db
        .select({ of: works.wikidataId, field: workExternalIds.source, to: workExternalIds.value })
        .from(workExternalIds)
        .innerJoin(works, eq(works.id, workExternalIds.workId))
        .where(inArray(works.wikidataId, ids)),
      db.select().from(collectionMembers).where(inArray(collectionMembers.workWikidataId, ids)),
      db
        .select({
          of: workRelations.fromWikidataId,
          field: workRelations.type,
          to: workRelations.toWikidataId,
        })
        .from(workRelations)
        .where(inArray(workRelations.fromWikidataId, ids)),
      db
        .select({
          of: workEntities.workWikidataId,
          field: workEntities.role,
          to: workEntities.entityWikidataId,
        })
        .from(workEntities)
        .where(inArray(workEntities.workWikidataId, ids)),
      db.select().from(seasons).where(inArray(seasons.wikidataId, ids)),
      db.select().from(collections).where(inArray(collections.wikidataId, ids)),
    ]);
  const namesOf = group(names, (row) => row.of);
  const membersOf = group(members, (row) => row.workWikidataId);
  const linksOf = group([...externalIds, ...relations, ...people], (row) => row.of);

  for (const work of held) {
    const lists: Record<string, string[]> = {};
    for (const { field, to } of linksOf.get(work.wikidataId) ?? []) {
      lists[field] = [...(lists[field] ?? []), to];
    }
    out.set(work.wikidataId, {
      wikidataId: work.wikidataId,
      part: null,
      name: work.title,
      values: {
        title: work.title,
        original_title: work.originalTitle,
        language: work.originalLanguage,
        kind: work.kind,
        type: work.type,
        format: work.format,
        adult: work.isAdult,
        description: work.description,
        release_date: written(work.releaseDate, work.releasePrecision),
        end_date: written(work.endDate, work.endPrecision),
        runtime: work.runtimeMinutes,
        episodes: work.episodeCount,
        seasons: work.seasonCount,
        volumes: work.volumeCount,
        countries: work.countries,
        platforms: work.platforms,
        genres: work.genres,
        tags: work.tags,
        age_ratings: work.ageRatings,
        logo: work.logo,
        [WIKIPEDIA_PAGES]: work.sitelinks,
        names: (namesOf.get(work.wikidataId) ?? []).map((row) => `${row.language}: ${row.title}`),
        [COLLECTIONS]: (membersOf.get(work.wikidataId) ?? []).map(
          (row) => row.collectionWikidataId + (row.ordinal === null ? "" : ` #${row.ordinal}`),
        ),
        ...lists,
      },
    });
  }
  for (const season of heldSeasons) {
    out.set(season.wikidataId, {
      wikidataId: season.seriesWikidataId,
      part: `season ${season.number}`,
      name: season.title ?? `Season ${season.number}`,
      values: {
        title: season.title,
        episodes: season.episodeCount,
        start_date: written(season.startDate, season.startPrecision),
      },
    });
  }
  for (const collection of groups) {
    out.set(collection.wikidataId, {
      wikidataId: collection.wikidataId,
      part: null,
      name: collection.title,
      values: {
        title: collection.title,
        type: collection.type,
        description: collection.description,
        names: collection.aliases,
        [WIKIPEDIA_PAGES]: collection.sitelinks,
      },
    });
  }
  return out;
}

/** What an item's values say now that they did not before, field by field. */
export function diffValues(
  before: Values,
  after: Values,
): Pick<Change, "field" | "before" | "after">[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
    (field): Pick<Change, "field" | "before" | "after">[] => {
      const [was, is] = [before[field] ?? null, after[field] ?? null];
      if (!Array.isArray(was) && !Array.isArray(is)) {
        return was === is ? [] : [{ field, before: was, after: is }];
      }
      const [old, now] = [was, is].map((list) => (Array.isArray(list) ? list : []));
      const left = old.filter((value) => !now.includes(value));
      const joined = now.filter((value) => !old.includes(value));
      return left.length + joined.length === 0 ? [] : [{ field, before: left, after: joined }];
    },
  );
}

/**
 * The changes between two readings of the same items. One that arrived or went is a single
 * change; `mergedInto` says where an item that went is found now.
 */
export function diffItems(
  before: Map<string, Item>,
  after: Map<string, Item>,
  mergedInto: Record<string, string> = {},
): Change[] {
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((id): Change[] => {
    const [was, is] = [before.get(id), after.get(id)];
    if (!is && was) {
      const { wikidataId, part, name } = was;
      return [{ wikidataId, part, field: "removed", before: name, after: mergedInto[id] ?? null }];
    }
    if (!is) return [];
    const { wikidataId, part, name } = is;
    if (!was) return [{ wikidataId, part, field: "added", before: null, after: name }];
    return diffValues(was.values, is.values).map((change) => ({ wikidataId, part, ...change }));
  });
}

export async function recordChanges(changes: Change[]): Promise<void> {
  for (const batch of chunks(changes, 5000)) await getDb().insert(catalogChanges).values(batch);
}

export async function forgetOldChanges(): Promise<void> {
  await getDb()
    .delete(catalogChanges)
    .where(lt(catalogChanges.at, sql`now() - make_interval(days => ${KEEP_DAYS})`));
}

const isList = (value: Change["before"]): value is string[] => Array.isArray(value);

/**
 * Several runs' changes, oldest first, as one: a field that moved twice is told once, from its
 * first value to its last, and one that ended where it began is not told at all.
 */
export function mergeChanges(changes: Change[]): Change[] {
  const byField = new Map<string, Change>();
  for (const change of changes) {
    const key = JSON.stringify([change.wikidataId, change.part, change.field]);
    const earlier = byField.get(key);
    if (!earlier) byField.set(key, change);
    else if (
      isList(earlier.before) &&
      isList(earlier.after) &&
      isList(change.before) &&
      isList(change.after)
    ) {
      const [left, joined] = [earlier, change].reduce<[string[], string[]]>(
        ([gone, come], step) => {
          const [out, into] = [step.before as string[], step.after as string[]];
          return [
            [...gone.filter((v) => !into.includes(v)), ...out.filter((v) => !come.includes(v))],
            [...come.filter((v) => !out.includes(v)), ...into.filter((v) => !gone.includes(v))],
          ];
        },
        [[], []],
      );
      byField.set(key, { ...change, before: left, after: joined });
    } else byField.set(key, { ...change, before: earlier.before });
  }
  return [...byField.values()].filter(({ before, after }) =>
    isList(before) && isList(after) ? before.length + after.length > 0 : before !== after,
  );
}

export interface ChangedTitle {
  wikidataId: string;
  title: string;
  type: string;
  year: string | null;
  changes: Change[];
}

/** A name that only moved to another language is no news either: "+ mul: Red − en: Red". */
export function newNames(changes: Change[]): Change[] {
  return changes.flatMap((change) => {
    const { field, before, after } = change;
    if (field !== "names" || !isList(before) || !isList(after)) return [change];
    const [was, is] = [before, after].map((names) => [
      ...new Set(names.map((name) => name.replace(/^[\w-]+: /, ""))),
    ]);
    const left = was.filter((name) => !is.includes(name));
    const joined = is.filter((name) => !was.includes(name));
    return left.length + joined.length > 0 ? [{ ...change, before: left, after: joined }] : [];
  });
}

/** One more Wikipedia page is a change to keep, but no news about a title. */
const NEWS = ne(catalogChanges.field, WIKIPEDIA_PAGES);

export async function countChangedTitles(since: Date): Promise<number> {
  const [{ n }] = await getDb()
    .select({ n: sql<number>`count(distinct ${catalogChanges.wikidataId})::int` })
    .from(catalogChanges)
    .innerJoin(works, eq(works.wikidataId, catalogChanges.wikidataId))
    .where(gt(catalogChanges.at, since));
  return n;
}

/** The best-known titles with news since then, best known first. */
export async function changedTitles(since: Date, limit: number): Promise<ChangedTitle[]> {
  const db = getDb();
  const changed = db
    .selectDistinct({ id: catalogChanges.wikidataId })
    .from(catalogChanges)
    .where(and(gt(catalogChanges.at, since), NEWS))
    .as("changed");
  const best = await db
    .select({
      wikidataId: works.wikidataId,
      title: works.title,
      type: works.type,
      year: sql<string | null>`left(${works.releaseDate}::text, 4)`,
    })
    .from(changed)
    .innerJoin(works, eq(works.wikidataId, changed.id))
    .leftJoin(workPopularity, eq(workPopularity.workId, works.id))
    .orderBy(sql`${workPopularity.score} desc nulls last`, desc(works.sitelinks))
    // Some to spare, for those whose changes were undone again or turn out to be no news.
    .limit(limit * 3);
  const rows = await db
    .select()
    .from(catalogChanges)
    .where(
      and(
        gt(catalogChanges.at, since),
        NEWS,
        inArray(
          catalogChanges.wikidataId,
          best.map((title) => title.wikidataId),
        ),
      ),
    )
    .orderBy(catalogChanges.at);
  const byTitle = group(await named(newNames(mergeChanges(rows))), (row) => row.wikidataId);
  return best
    .flatMap((title) => {
      const changes = byTitle.get(title.wikidataId);
      return changes ? [{ ...title, changes }] : [];
    })
    .slice(0, limit);
}

/** Everything kept about one title, newest first. */
export async function titleHistory(wikidataId: string): Promise<(Change & { at: Date })[]> {
  const rows = await getDb()
    .select()
    .from(catalogChanges)
    .where(eq(catalogChanges.wikidataId, wikidataId))
    .orderBy(desc(catalogChanges.at), catalogChanges.part, catalogChanges.field);
  return named(rows);
}

/** How many titles had each field changed since then, most first. */
export async function changedFields(since: Date): Promise<{ field: string; titles: number }[]> {
  const part = sql`case when ${catalogChanges.part} is null then '' when ${catalogChanges.part} like 'season %' then 'season ' else 'episode ' end`;
  const field = sql<string>`${part} || ${catalogChanges.field}`;
  return getDb()
    .select({ field, titles: sql<number>`count(distinct ${catalogChanges.wikidataId})::int` })
    .from(catalogChanges)
    .where(gt(catalogChanges.at, since))
    .groupBy(sql`1`)
    .orderBy(sql`2 desc`);
}

/** Fields whose values are Wikidata ids: of people, companies, places, other titles. */
const LINKS = new Set<string>([...RELATION_KINDS, ...ENTITY_ROLES, COLLECTIONS]);
const ID = /^Q\d+/;

/** The same changes with names where they point at things by Wikidata id. */
async function named<T extends Change>(changes: T[]): Promise<T[]> {
  const points = (change: Change) => LINKS.has(change.field) || change.field === "removed";
  const ids = new Set(
    changes
      .filter(points)
      .flatMap(({ before, after }) => [before, after].flat())
      .flatMap((value) => ID.exec(String(value))?.[0] ?? []),
  );
  const names = new Map<string, string>();
  const db = getDb();
  for (const batch of chunks([...ids], 1000)) {
    const found = await Promise.all([
      db
        .select({ id: entities.wikidataId, name: entities.name })
        .from(entities)
        .where(inArray(entities.wikidataId, batch)),
      ...[works, collections].map((table) =>
        db
          .select({ id: table.wikidataId, name: table.title })
          .from(table)
          .where(inArray(table.wikidataId, batch)),
      ),
    ]);
    for (const { id, name } of found.flat()) if (name) names.set(id, name);
  }
  const name = (value: string) => value.replace(ID, (id) => names.get(id) ?? id);
  const nameAll = (value: Change["before"]) =>
    isList(value) ? value.map(name) : typeof value === "string" ? name(value) : value;
  return changes.map((change) =>
    points(change)
      ? { ...change, before: nameAll(change.before), after: nameAll(change.after) }
      : change,
  );
}

const MAX_VALUE = 80;
const MAX_LISTED = 5;

function show(value: Change["before"]): string {
  if (isList(value)) {
    const more = value.length > MAX_LISTED ? ` and ${value.length - MAX_LISTED} more` : "";
    return value.slice(0, MAX_LISTED).map(show).join(", ") + more;
  }
  const text = String(value);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE - 1).trimEnd()}…` : text;
}

const label = (field: string) => {
  const text = field.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** "Release date: 2013 → 2014-11-05", "Cast: + Matt Damon", "New", "S3E5 title: + Pilot". */
export function describeChange({ part, field, before, after }: Change): string {
  const what = part ? `${label(part)} ${field.replaceAll("_", " ")}` : label(field);
  if (field === "added") return part ? `${label(part)}: + ${show(after)}` : "New";
  if (field === "removed") {
    return `${part ? label(part) : "Title"} removed: ${show(before)}${after ? `, now part of ${show(after)}` : ""}`;
  }
  const empty = (value: Change["before"]) =>
    value === null || (isList(value) && value.length === 0);
  if (empty(before)) return `${what}: + ${show(after)}`;
  if (empty(after)) return `${what}: − ${show(before)}`;
  return isList(before)
    ? `${what}: + ${show(after)} − ${show(before)}`
    : `${what}: ${show(before)} → ${show(after)}`;
}

/** A title's changes in a few lines: new episodes in one, and the rest up to `limit`. */
export function describeChanges(changes: Change[], limit = Number.POSITIVE_INFINITY): string[] {
  if (changes.some((change) => !change.part && change.field === "added")) return ["New"];
  const isNewEpisode = (change: Change) =>
    change.field === "added" && /^S\d+E\d+$/.test(change.part ?? "");
  const episodes = changes.filter(isNewEpisode).length;
  const lines = [
    ...changes.filter((change) => !isNewEpisode(change)).map(describeChange),
    ...(episodes > 0 ? [`Episodes: + ${episodes}`] : []),
  ];
  return lines.length > limit
    ? [...lines.slice(0, limit), `and ${lines.length - limit} more`]
    : lines;
}
