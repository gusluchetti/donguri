/** The library tables: reads and writes of `entries`. Server-side only, no request state. */
import { and, desc, eq, sql } from "drizzle-orm";
import * as z from "zod/mini";
import type { getDb } from "~/db";
import { ENTRY_STATUSES, ENTRY_TAGS, type Entry, entries, type Work, works } from "~/db/schema";
import type { RunWatchedEpisodes, WatchedEpisodes } from "~/features/entries/entries.tracking";

type Db = ReturnType<typeof getDb>;

export type EntryStatus = (typeof ENTRY_STATUSES)[number];
export type EntryTag = (typeof ENTRY_TAGS)[number];

export interface EntryInput {
  wikidataId: string;
  status: EntryStatus;
  /** Kept only while the status is done. */
  tags?: readonly EntryTag[] | null;
  rating?: number | null;
  isFavorite?: boolean | null;
  replayCount?: number | null;
  /** YYYY-MM-DD */
  watchedOn?: string | null;
  /**
   * Series. Null or absent means "nothing known" and `{}` means "none watched": the
   * difference matters when the entry is written to a PDS (see entries.pds.ts).
   */
  watchedEpisodes?: WatchedEpisodes | RunWatchedEpisodes | null;
  episodeProgress?: number | null;
}

/** season number -> episode number -> the day it was watched. */
const seasonMap = z.record(
  z.string().check(z.regex(/^\d{1,3}$/)),
  z.record(z.string().check(z.regex(/^\d{1,4}$/)), z.string().check(z.maxLength(30))),
);
/** One watch-through, or several (a rewatch starts a new run). */
export const watchedEpisodesSchema = z.union([
  z.strictObject({ runs: z.array(seasonMap).check(z.maxLength(50)) }),
  seasonMap,
]);

/** Episode data from outside (a form, a PDS record), or null when it is not that. */
export function parseWatchedEpisodes(raw: unknown): WatchedEpisodes | RunWatchedEpisodes | null {
  const parsed = watchedEpisodesSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isEntryStatus(value: unknown): value is EntryStatus {
  return ENTRY_STATUSES.includes(value as EntryStatus);
}

/** The known tags in a list from outside (a form, a PDS record), each once, in a fixed order. */
export function parseTags(raw: unknown): EntryTag[] {
  return Array.isArray(raw) ? ENTRY_TAGS.filter((tag) => raw.includes(tag)) : [];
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
 * A user's library, most recently changed first. Entries whose title is not in the catalog
 * (yet) are kept in the table but left out here: there is nothing to show for them.
 */
export async function listEntries(db: Db, userId: string): Promise<{ entry: Entry; work: Work }[]> {
  return db
    .select({ entry: entries, work: works })
    .from(entries)
    .innerJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(entries.userId, userId))
    .orderBy(desc(entries.updatedAt));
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

export async function trackedStatuses(db: Db, userId: string): Promise<Record<string, string>> {
  const rows = await db
    .select({ wikidataId: entries.wikidataId, status: entries.status })
    .from(entries)
    .where(eq(entries.userId, userId));
  return Object.fromEntries(rows.map((row) => [row.wikidataId, row.status]));
}

/**
 * Create or change an entry. `completedAt` is set the first time an entry becomes done and
 * cleared when it stops being so; tags are kept only while it is done. `at` is when the change happened (now, unless the
 * change is being copied in from the user's PDS).
 */
export async function saveEntry(
  db: Db,
  userId: string,
  input: EntryInput,
  at: Date = new Date(),
  /** For an entry read from elsewhere that knows these moments; otherwise both are `at`. */
  known: { createdAt?: Date; completedAt?: Date } = {},
): Promise<Entry> {
  const existing = await getEntry(db, userId, input.wikidataId);
  const firstDone = known.completedAt ?? at;
  const completedAt =
    input.status === "done"
      ? existing?.status === "done"
        ? (existing.completedAt ?? firstDone)
        : firstDone
      : null;
  const values = {
    status: input.status,
    tags: input.status === "done" ? parseTags(input.tags) : [],
    rating: input.rating ?? null,
    isFavorite: input.isFavorite ?? false,
    replayCount: input.replayCount ?? 0,
    watchedOn: input.watchedOn && ISO_DAY.test(input.watchedOn) ? input.watchedOn : null,
    watchedEpisodes: input.watchedEpisodes ?? null,
    episodeProgress: input.episodeProgress ?? null,
    completedAt,
    updatedAt: at,
  };
  const [row] = await db
    .insert(entries)
    .values({ userId, wikidataId: input.wikidataId, createdAt: known.createdAt ?? at, ...values })
    .onConflictDoUpdate({ target: [entries.userId, entries.wikidataId], set: values })
    .returning();
  return row;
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
