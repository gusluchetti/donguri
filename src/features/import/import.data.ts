/** Finding a file's titles in the catalog, writing them, and taking them out again. Server only. */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import {
  entities,
  entries,
  lastImports,
  seasons,
  workEntities,
  workExternalIds,
  workSearch,
  works,
} from "~/db/schema";
import type { WorkKind, WorkType } from "~/db/words";
import { getEntry, saveEntry, saveNote } from "~/features/entries/entries.data";
import { seasonsOf } from "~/features/works/works.data";
import { yearOf } from "~/lib/partial-date";
import { searchKey } from "~/lib/search";
import type { Candidate, ImportRow, Match } from "./import";
import { fillGaps, type PlannedRow, planEntry } from "./import.plan";
import { booksByIsbn } from "./openlibrary";

type Db = ReturnType<typeof getDb>;

/** How many titles are offered for a row that could be several. */
const MOST_CANDIDATES = 6;

interface Found extends Candidate {
  kind: string;
  sitelinks: number;
}

const columns = {
  id: works.wikidataId,
  title: works.title,
  kind: works.kind,
  type: works.type,
  releaseDate: works.releaseDate,
  sitelinks: works.sitelinks,
};
type Row = {
  id: string;
  title: string;
  kind: WorkKind;
  type: WorkType;
  releaseDate: string | null;
  sitelinks: number;
};
const found = (row: Row, season: number | null = null): Found => ({
  id: row.id,
  title: row.title,
  year: yearOf(row.releaseDate),
  type: row.type,
  season,
  kind: row.kind,
  sitelinks: row.sitelinks,
});

/** "source value" -> the titles that have that id. */
async function byIds(db: Db, rows: readonly ImportRow[]): Promise<Map<string, Found[]>> {
  const wanted = Map.groupBy(
    rows.flatMap((row) => row.ids),
    (id) => id.source,
  );
  const hits = new Map<string, Found[]>();
  const add = (key: string, hit: Found) => hits.set(key, [...(hits.get(key) ?? []), hit]);
  for (const [source, ids] of wanted) {
    const values = [...new Set(ids.map((id) => id.value))];
    const rowsFound = await db
      .select({ value: workExternalIds.value, ...columns })
      .from(workExternalIds)
      .innerJoin(works, eq(works.id, workExternalIds.workId))
      .where(and(eq(workExternalIds.source, source), inArray(workExternalIds.value, values)));
    for (const { value, ...row } of rowsFound) add(`${source} ${value}`, found(row));
    if (source !== "mal") continue;
    // MyAnimeList gives each season an id of its own. A season says more than its show does.
    const inSeasons = await db
      .select({ malIds: seasons.malIds, number: seasons.number, ...columns })
      .from(seasons)
      .innerJoin(works, eq(works.wikidataId, seasons.seriesWikidataId))
      .where(sql`${seasons.malIds} && ${sql.param(values)}::text[]`);
    for (const { malIds, number, ...row } of inSeasons) {
      for (const id of malIds.filter((malId) => values.includes(malId))) {
        const key = `mal ${id}`;
        hits.set(key, [
          ...(hits.get(key) ?? []).filter((hit) => hit.id !== row.id),
          found(row, number),
        ]);
      }
    }
  }
  return hits;
}

const SEASON_WORDS =
  /\s*[:(-]?\s*(?:(\d+)(?:st|nd|rd|th) season|season (\d+)|(?:part|cour) \d+|\s(\d)|\s(I{2,3}|IV|V))\)?$/i;
const ROMAN: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5 };

/** "Free! 2nd Season" is the second season of "Free!". */
export function seasonInTitle(title: string): { title: string; season: number } | null {
  const match = SEASON_WORDS.exec(title);
  if (!match || match.index === 0) return null;
  const number = match[1] ?? match[2] ?? match[3];
  return {
    title: title.slice(0, match.index),
    season: number ? Number(number) : (ROMAN[match[4]?.toUpperCase()] ?? 1),
  };
}

/** Name as search reads it -> the titles that go by it, in any language the catalog has. */
async function byNames(db: Db, names: string[]): Promise<Map<string, Found[]>> {
  const terms = [...new Set(names.map(searchKey))].filter(Boolean);
  if (!terms.length) return new Map();
  const rows = await db
    .select({ term: workSearch.term, ...columns })
    .from(workSearch)
    .innerJoin(works, eq(works.id, workSearch.workId))
    .where(and(inArray(workSearch.term, terms), eq(workSearch.shorthand, false)));
  return Map.groupBy(
    rows.map(({ term, ...row }) => ({ term, ...found(row) })),
    (hit) => hit.term,
  );
}

/** "Dune: The Graphic Novel" and "Kind of Blue (Legacy Edition)", without what comes after. */
const shorter = (title: string) => title.split(/\s*(?:[:([]| - )/)[0];

/** "J.K. Rowling" and "J. K. Rowling" are one person. */
const makerKey = (name: string) => searchKey(name).replaceAll(" ", "");

/** Title -> who made it. */
async function makersOf(db: Db, ids: string[]): Promise<Map<string, Set<string>>> {
  const makers = new Map<string, Set<string>>();
  if (!ids.length) return makers;
  const rows = await db
    .select({ id: workEntities.workWikidataId, name: entities.searchKey })
    .from(workEntities)
    .innerJoin(entities, eq(entities.wikidataId, workEntities.entityWikidataId))
    .where(inArray(workEntities.workWikidataId, ids));
  for (const { id, name } of rows) {
    if (name) makers.set(id, (makers.get(id) ?? new Set()).add(makerKey(name)));
  }
  return makers;
}

const shown = ({ id, title, year, type, season }: Found): Candidate => ({
  id,
  title,
  year,
  type,
  season,
});

/**
 * Same title and year, or same title and maker, and only one such: a match. Anything less is
 * for the person to say.
 */
function byName(
  row: ImportRow,
  names: Map<string, Found[]>,
  makers: Map<string, Set<string>>,
): Match {
  // MyAnimeList knows no western series and no western comics.
  const [isAnime, isManga] = ["mal", "mal_manga"].map((source) =>
    row.ids.some((id) => id.source === source),
  );
  const named = (title: string) =>
    (names.get(searchKey(title)) ?? []).filter(
      (hit) =>
        (row.kinds as string[]).includes(hit.kind) &&
        (!isAnime || hit.type === "anime") &&
        (!isManga || hit.type !== "comic"),
    );
  const away = (hit: Found) =>
    row.year === null || hit.year === null ? 2 : Math.abs(row.year - hit.year);
  const by = row.by && makerKey(row.by);
  const isBy = (hit: Found) => !!by && !!makers.get(hit.id)?.has(by);
  const unsure = (hits: Found[]): Match => ({
    sure: false,
    candidates: hits
      .sort(
        (a, b) =>
          Number(isBy(b)) - Number(isBy(a)) || away(a) - away(b) || b.sitelinks - a.sitelinks,
      )
      .slice(0, MOST_CANDIDATES)
      .map(shown),
  });

  const hits = named(row.title);
  if (hits.length) {
    const made = hits.filter(isBy);
    if (made.length === 1) return { sure: true, candidates: [shown(made[0])] };
    if (made.length) return unsure(made);
    // Somebody else's book of the same name is not it, unless it is of the same year: then the
    // two may only spell the name differently. One with no maker known might be it.
    const isYear = (hit: Found) => hit.year !== null && hit.year === row.year;
    const others = (hit: Found) => !!by && makers.has(hit.id);
    const near = hits.filter((hit) =>
      others(hit) ? isYear(hit) : row.year === null || away(hit) <= 2,
    );
    const exact = near.filter((hit) => isYear(hit) && !others(hit));
    if (exact.length === 1) return { sure: true, candidates: [shown(exact[0])] };
    return unsure(near);
  }
  if (by) return unsure(named(shorter(row.title)).filter(isBy));
  const part = seasonInTitle(row.title);
  return unsure(
    part
      ? named(part.title).map((hit) => ({ ...hit, season: hit.kind === "tv" ? part.season : null }))
      : [],
  );
}

/** Rows with an ISBN, which is an edition's, get the ids of the book it is an edition of. */
async function withBookIds(rows: readonly ImportRow[], find: typeof booksByIsbn) {
  const isIsbn = (id: ImportRow["ids"][number]) => id.source === "isbn";
  const editions = rows.flatMap((row) => row.ids.find(isIsbn)?.value ?? []);
  if (!editions.length) return rows;
  const books = await find(editions);
  return rows.map((row) => ({
    ...row,
    ids: row.ids.flatMap((id) =>
      isIsbn(id)
        ? (books.get(id.value) ?? []).map((value) => ({ source: "openlibrary", value }))
        : id,
    ),
  }));
}

/** Which titles of the catalog a file's rows are, in the rows' order. */
export async function matchRows(
  db: Db,
  asRead: readonly ImportRow[],
  findBooks = booksByIsbn,
): Promise<Match[]> {
  const rows = await withBookIds(asRead, findBooks);
  const ids = await byIds(db, rows);
  const matches = rows.map((row): Match | null => {
    for (const { source, value } of row.ids) {
      const hits = ids.get(`${source} ${value}`) ?? [];
      // Two titles with one id are told apart by their kind, if anything.
      const alike = hits.filter((hit) => (row.kinds as string[]).includes(hit.kind));
      const left = alike.length ? alike : hits;
      if (left.length) {
        return { sure: left.length === 1, candidates: left.slice(0, MOST_CANDIDATES).map(shown) };
      }
    }
    return null;
  });
  const rest = rows.filter((_, i) => matches[i] === null);
  const names = await byNames(
    db,
    rest.flatMap(({ title, by }) => [
      title,
      by ? shorter(title) : (seasonInTitle(title)?.title ?? title),
    ]),
  );
  const makers = await makersOf(
    db,
    rest.some((row) => row.by) ? [...names.values()].flat().map((hit) => hit.id) : [],
  );
  return rows.map((row, i) => matches[i] ?? byName(row, names, makers));
}

export interface PickedRow {
  id: string;
  season: number | null;
  row: ImportRow;
}

export interface Imported {
  added: number;
  filled: number;
  /** There already, with nothing to gain. */
  same: number;
}

/** A new import begins, and the one before it can no longer be undone. */
export async function beginImport(db: Db, userId: string, source: string): Promise<Date> {
  const madeAt = new Date();
  const values = { source, madeAt, changes: [] };
  await db
    .insert(lastImports)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: lastImports.userId, set: values });
  return madeAt;
}

const lastOf = async (db: Db, userId: string) =>
  (await db.select().from(lastImports).where(eq(lastImports.userId, userId)).limit(1)).at(0);

/** Write some of a file's titles as part of the import under way. */
export async function importTitles(
  db: Db,
  userId: string,
  picks: readonly PickedRow[],
  { notes }: { notes: boolean },
): Promise<Imported> {
  const last = await lastOf(db, userId);
  if (!last) throw new Error("no import under way");
  const at = last.madeAt;
  const byTitle = Map.groupBy(picks, (pick) => pick.id);
  const known = new Map(
    (
      await db
        .select()
        .from(works)
        .where(inArray(works.wikidataId, [...byTitle.keys()]))
    ).map((work) => [work.wikidataId, work]),
  );
  const counts: Imported = { added: 0, filled: 0, same: 0 };
  for (const [id, rows] of byTitle) {
    const work = known.get(id);
    if (!work) continue;
    const planned = planEntry(
      rows.map(({ row, season }): PlannedRow => ({ ...row, season })),
      {
        kind: work.kind,
        volumeCount: work.volumeCount,
        seasons: (work.kind === "tv" ? await seasonsOf(work) : []).map((season) => ({
          ...season,
          whole: season.dataSource === "total",
        })),
      },
    );
    if (!notes) planned.note = null;
    const mine = await getEntry(db, userId, id);
    const gained = mine && fillGaps(mine, planned);
    // Two editions of a game are one title here. Time played only grows.
    const minutes = rows.reduce((sum, { row }) => sum + (row.minutesPlayed ?? 0), 0);
    const playedMore = minutes > (mine?.minutesPlayed ?? 0);
    if (mine && !gained && !playedMore) {
      counts.same++;
      continue;
    }
    // Noted before it is written: a change noted and not made is passed over when undoing.
    const before = mine && {
      rating: mine.rating,
      times: mine.times,
      note: mine.note,
      completedAt: mine.completedAt?.toISOString() ?? null,
      loggedAt: mine.loggedAt?.toISOString() ?? null,
      minutesPlayed: mine.minutesPlayed,
    };
    await db
      .update(lastImports)
      .set({ changes: sql`${lastImports.changes} || ${JSON.stringify([{ id, before }])}::jsonb` })
      .where(eq(lastImports.userId, userId));
    const finished = planned.times.flatMap((time) => time.finishedOn ?? []).sort()[0];
    const last = [
      ...planned.times.flatMap((time) => [time.startedOn ?? [], time.finishedOn ?? []].flat()),
      ...rows.flatMap(({ row }) => row.lastOn ?? []),
    ]
      .sort()
      .at(-1);
    const noon = (day: string | undefined) => (day ? new Date(`${day}T12:00:00Z`) : null);
    await saveEntry(
      db,
      userId,
      mine ? { ...mine, ...gained } : { wikidataId: id, ...planned },
      at,
      // With no day in the file, none is made up: it was not done today.
      {
        completedAt: noon(finished),
        loggedAt: mine?.loggedAt ?? noon(last),
        minutesPlayed: playedMore ? minutes : undefined,
      },
    );
    const note = mine ? gained && gained.note !== mine.note && gained.note : planned.note;
    if (note) await saveNote(db, userId, id, { text: note, spoilers: false, isPublic: false }, at);
    counts[mine ? "filled" : "added"]++;
  }
  return counts;
}

/** The import that can be undone, if there is one. */
export async function lastImport(db: Db, userId: string) {
  const last = await lastOf(db, userId);
  if (!last?.changes.length) return null;
  return { source: last.source, madeAt: last.madeAt, titles: last.changes.length };
}

/** What the last import wrote and nobody has changed since. */
async function untouched(db: Db, userId: string) {
  const last = await lastOf(db, userId);
  if (!last?.changes.length) return null;
  const before = new Map(last.changes.map((change) => [change.id, change.before]));
  const rows = await db
    .select({ entry: entries.id, id: entries.wikidataId })
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.updatedAt, last.madeAt)));
  return rows
    .filter((row) => before.has(row.id))
    .map((row) => ({ ...row, before: before.get(row.id) ?? null }));
}

/** The titles undoing takes out of the catalog. */
export async function addedByImport(db: Db, userId: string): Promise<string[]> {
  return ((await untouched(db, userId)) ?? []).filter((row) => !row.before).map((row) => row.id);
}

/**
 * Put the catalog back as it was before the last import. A title changed since is the person's
 * own by now, and stays. Returns how many were put back.
 */
export async function undoImport(db: Db, userId: string): Promise<number> {
  const rows = (await untouched(db, userId)) ?? [];
  const added = rows.filter((row) => !row.before).map((row) => row.entry);
  await db.transaction(async (tx) => {
    if (added.length) await tx.delete(entries).where(inArray(entries.id, added));
    for (const { entry, before } of rows) {
      if (!before) continue;
      const { completedAt, loggedAt, ...was } = before;
      await tx
        .update(entries)
        .set({
          ...was,
          completedAt: completedAt ? new Date(completedAt) : null,
          loggedAt: typeof loggedAt === "string" ? new Date(loggedAt) : loggedAt,
          updatedAt: new Date(),
        })
        .where(eq(entries.id, entry));
    }
    await tx.delete(lastImports).where(eq(lastImports.userId, userId));
  });
  return rows.length;
}
