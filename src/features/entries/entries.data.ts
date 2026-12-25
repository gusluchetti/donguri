/** The library tables: reads and writes of `entries`. Server-side only, no request state. */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import * as z from "zod/mini";
import type { getDb } from "~/db";
import {
  type Entry,
  entries,
  type Known,
  seasons,
  type Time,
  type Work,
  type WorkKind,
  works,
} from "~/db/schema";
import { ENTRY_MARKS, ENTRY_STATUSES, type EntryMark, type EntryStatus } from "~/db/words";
import { newestRating, tidyTime } from "~/features/entries/entries.tracking";

type Db = ReturnType<typeof getDb>;

export interface EntryInput {
  wikidataId: string;
  status: EntryStatus;
  marks?: readonly EntryMark[] | null;
  rating?: number | null;
  isFavorite?: boolean | null;
  /** Each time through, oldest first. A title that is not next always has one. */
  times?: readonly Time[] | null;
  episodeProgress?: number | null;
}

const isoDay = (at: Date) => at.toISOString().slice(0, 10);

/** season number -> episode number -> the day it was watched. */
const seasonMap = z.record(
  z.string().check(z.regex(/^\d{1,3}$/)),
  z.record(z.string().check(z.regex(/^\d{1,4}$/)), z.string().check(z.maxLength(30))),
);
const day = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/));
export const ratingSchema = z.int().check(z.minimum(0), z.maximum(100));
/** Times through from outside: a form, or a file. */
export const timesSchema = z
  .array(
    z.object({
      done: z.boolean(),
      startedOn: z.optional(day),
      finishedOn: z.optional(day),
      rating: z.optional(ratingSchema),
      episodes: z.optional(seasonMap),
    }),
  )
  .check(z.maxLength(100));

/** Watched episodes from outside (a PDS record), or null when it is not that. */
export function parseEpisodes(raw: unknown): z.infer<typeof seasonMap> | null {
  const parsed = seasonMap.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function isEntryStatus(value: unknown): value is EntryStatus {
  return ENTRY_STATUSES.includes(value as EntryStatus);
}

/** The known marks in a list from outside (a form, a PDS record), each once, in a fixed order. */
export function parseMarks(raw: unknown): EntryMark[] {
  return Array.isArray(raw) ? ENTRY_MARKS.filter((mark) => raw.includes(mark)) : [];
}

export async function getEntry(db: Db, userId: string, wikidataId: string): Promise<Entry | null> {
  const [row] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.wikidataId, wikidataId)))
    .limit(1);
  return row ?? null;
}

/**
 * A user's library, last logged first. Entries whose title is not in the catalog
 * (yet) are kept in the table but left out here: there is nothing to show for them.
 */
export async function listEntries(db: Db, userId: string) {
  // Only what a row of the catalog shows of its title: a person can have thousands.
  return db
    .select({
      entry: entries,
      work: {
        wikidataId: works.wikidataId,
        title: works.title,
        kind: works.kind,
        type: works.type,
        episodeCount: works.episodeCount,
        volumeCount: works.volumeCount,
        runtimeMinutes: works.runtimeMinutes,
        genres: works.genres,
        countries: works.countries,
        releaseDate: works.releaseDate,
      },
    })
    .from(entries)
    .innerJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(entries.userId, userId))
    .orderBy(sql`${entries.loggedAt} desc nulls last`, desc(entries.updatedAt));
}

/**
 * Every entry a user has, oldest first, each with its work where the catalog has one. For the
 * export: unlike `listEntries`, nothing of theirs is left out.
 */
export async function allEntries(
  db: Db,
  userId: string,
): Promise<{ entry: Entry; work: Work | null }[]> {
  return db
    .select({ entry: entries, work: works })
    .from(entries)
    .leftJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(entries.userId, userId))
    .orderBy(entries.createdAt, entries.id);
}

/** The kinds that go on after they start, and so can have news. */
const FOLLOWED: WorkKind[] = ["tv", "comic"];

/** What the catalog knows now of each of these titles, for the kinds that can have news. */
export async function knownNow(db: Db, wikidataIds: string[]): Promise<Map<string, Known>> {
  if (!wikidataIds.length) return new Map();
  const { seriesWikidataId, number, episodeCount, episodeItems } = seasons;
  const rows = await db
    .select({
      id: works.wikidataId,
      seasons: sql<number>`count(distinct ${number})::int`,
      episodes: sql<number>`greatest(${works.episodeCount},
        sum(coalesce(${episodeCount}, ${episodeItems})), 0)::int`,
      volumes: sql<number>`coalesce(${works.volumeCount}, 0)`,
      dates: sql<number>`num_nonnulls(${works.releaseDate}, ${works.endDate})`,
    })
    .from(works)
    .leftJoin(seasons, eq(seriesWikidataId, works.wikidataId))
    .where(and(inArray(works.wikidataId, wikidataIds), inArray(works.kind, FOLLOWED)))
    .groupBy(works.id);
  return new Map(rows.map(({ id, ...known }) => [id, known]));
}

/** The owner has opened the title's page: what is known of it now is no longer news. */
export async function markSeen(db: Db, userId: string, wikidataId: string): Promise<void> {
  const seen = (await knownNow(db, [wikidataId])).get(wikidataId) ?? null;
  await db
    .update(entries)
    .set({ seen })
    .where(and(eq(entries.userId, userId), eq(entries.wikidataId, wikidataId)));
}

export async function trackedStatuses(db: Db, userId: string): Promise<Record<string, string>> {
  const rows = await db
    .select({ wikidataId: entries.wikidataId, status: entries.status })
    .from(entries)
    .where(eq(entries.userId, userId));
  return Object.fromEntries(rows.map((row) => [row.wikidataId, row.status]));
}

/**
 * An entry's times and rating, made to agree: only the last time is open, a title that is not
 * next has a time, one that is done has none open, and the title's rating is its newest.
 */
function settleTimes(input: EntryInput): { times: Time[]; rating: number | null } {
  const times = (input.times ?? []).map(tidyTime);
  if (!times.length && input.status !== "next") times.push({ done: false });
  const last = times.length - 1;
  for (const [i, time] of times.entries()) {
    if (i < last || input.status === "done") time.done = true;
  }
  const rating = newestRating(times) ?? input.rating ?? null;
  if (last >= 0 && rating !== null && newestRating(times) === null) times[last].rating = rating;
  return { times: times.map(tidyTime), rating };
}

/**
 * Create or change an entry; its note is not touched (see `saveNote`). `completedAt` is set the
 * first time an entry is done, and kept whatever its status is after that; only one set the
 * same day, by a slip put right at once, goes. `at` is when the change happened (now, unless it
 * is being copied in from the user's PDS).
 */
export async function saveEntry(
  db: Db,
  userId: string,
  input: EntryInput,
  at: Date = new Date(),
  /**
   * For an entry read from elsewhere that knows these moments; otherwise each is `at`. Null
   * for a day nobody knows. The time played is left as it is unless given.
   */
  known: {
    createdAt?: Date;
    completedAt?: Date | null;
    loggedAt?: Date | null;
    minutesPlayed?: number;
  } = {},
): Promise<Entry> {
  const existing = await getEntry(db, userId, input.wikidataId);
  const { times, rating } = settleTimes(input);
  const everDone = times.some((time) => time.done);
  const wasDone = existing?.times.some((time) => time.done);
  let completedAt = (existing ?? known).completedAt ?? null;
  if (everDone && !wasDone)
    completedAt ??= known.completedAt === undefined ? at : known.completedAt;
  if (!everDone && completedAt && isoDay(completedAt) === isoDay(at)) completedAt = null;
  const values = {
    status: input.status,
    marks: parseMarks(input.marks),
    rating,
    isFavorite: input.isFavorite ?? false,
    times,
    episodeProgress: input.episodeProgress ?? null,
    completedAt,
    loggedAt: known.loggedAt === undefined ? at : known.loggedAt,
    minutesPlayed: known.minutesPlayed,
    updatedAt: at,
  };
  const seen = existing ? null : (await knownNow(db, [input.wikidataId])).get(input.wikidataId);
  const [row] = await db
    .insert(entries)
    .values({
      userId,
      wikidataId: input.wikidataId,
      createdAt: known.createdAt ?? at,
      seen,
      ...values,
    })
    .onConflictDoUpdate({ target: [entries.userId, entries.wikidataId], set: values })
    .returning();
  return row;
}

/**
 * Put a title in the catalog from a list, with nothing said but its status. One that is there
 * already is left as it is, whatever the list knew: null, and nothing is written.
 */
export async function addEntry(
  db: Db,
  userId: string,
  { wikidataId, status }: Pick<EntryInput, "wikidataId" | "status">,
): Promise<Entry | null> {
  if (await getEntry(db, userId, wikidataId)) return null;
  return saveEntry(db, userId, { wikidataId, status });
}

/** The longest note, in characters. */
export const NOTE_MAX = 10_000;

export interface NoteInput {
  text: string;
  spoilers: boolean;
  /** Also published as a review: only for someone signed in with an AT Protocol account. */
  isPublic: boolean;
}

/**
 * Write, change or (with no text) remove the note on an entry. Null when there is no entry. A
 * removed note is kept as "", not null: it says a review still on the PDS is to be taken down.
 */
export async function saveNote(
  db: Db,
  userId: string,
  wikidataId: string,
  { text, spoilers, isPublic }: NoteInput,
  at: Date = new Date(),
): Promise<Entry | null> {
  const note = text.trim();
  const [row] = await db
    .update(entries)
    .set({
      note,
      noteSpoilers: !!note && spoilers,
      notePublic: !!note && isPublic,
      updatedAt: at,
    })
    .where(and(eq(entries.userId, userId), eq(entries.wikidataId, wikidataId)))
    .returning();
  return row ?? null;
}

export async function removeEntry(db: Db, userId: string, wikidataId: string): Promise<boolean> {
  const removed = await db
    .delete(entries)
    .where(and(eq(entries.userId, userId), eq(entries.wikidataId, wikidataId)))
    .returning({ id: entries.id });
  return removed.length > 0;
}

export async function markSynced(db: Db, entryId: string, at: Date = new Date()): Promise<void> {
  await db.update(entries).set({ syncedAt: at }).where(eq(entries.id, entryId));
}

/** Changes whenever the library does: "<count>:<latest change>". Cheap cache check. */
export async function libraryFingerprint(db: Db, userId: string): Promise<string> {
  const [row] = await db
    .select({
      count: sql<number>`count(*)`,
      latest: sql<string | null>`max(${entries.updatedAt})`,
    })
    .from(entries)
    .where(eq(entries.userId, userId));
  return `${row.count}:${row.latest ?? ""}`;
}

export async function workFor(db: Db, wikidataId: string): Promise<Work | null> {
  const [row] = await db.select().from(works).where(eq(works.wikidataId, wikidataId)).limit(1);
  return row ?? null;
}
