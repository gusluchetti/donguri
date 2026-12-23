/**
 * A user's entries, as the pages use them. Reads and writes `entries` (see entries.data.ts)
 * and gives each row the title and type of its work.
 */

import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import type { Entry, Work } from "~/db/schema";
import { ENTRY_MARKS, ENTRY_STATUSES } from "~/db/words";
import { noteActivity } from "~/features/activity/activity.session";
import { getAuthenticatedAgent } from "~/features/auth/auth.agent";
import { getSessionData, requireAuth } from "~/features/auth/auth.session";
import { alsoOnPds } from "~/features/entries/entries.also";
import { catalogOf } from "~/features/entries/entries.catalog";
import {
  addEntry,
  allEntries,
  getEntry,
  knownNow,
  libraryFingerprint,
  markSeen,
  NOTE_MAX,
  ratingSchema,
  removeEntry,
  saveEntry,
  saveNote,
  timesSchema,
  trackedStatuses,
  workFor,
} from "~/features/entries/entries.data";
import { EXPORT_FORMATS, type ExportFile, exportFile } from "~/features/entries/entries.export";
import { type Known, newsOf } from "~/features/entries/entries.news";
import { deleteEntryRecord, pushEntry, pushReview } from "~/features/entries/entries.pds";
import {
  again,
  changeCurrent,
  isOneSitting,
  logNextEpisode,
  nextVolume,
} from "~/features/entries/entries.tracking";
import { seasonsOf } from "~/features/works/works.data";
import { m } from "~/paraglide/messages";

/** An entry as the pages use it: with its title and type, which live on the work. */
export type EntryView = ReturnType<typeof toEntryView>;

function toEntryView(entry: Entry, work: Work | null, now?: Known) {
  return {
    news: newsOf(entry.seen, now),
    id: entry.id,
    userId: entry.userId,
    workWikidataId: entry.wikidataId,
    workTitle: work?.title ?? null,
    kind: work?.kind ?? null,
    type: work?.type ?? null,
    status: entry.status,
    marks: entry.marks,
    rating: entry.rating,
    episodeProgress: entry.episodeProgress,
    isFavorite: entry.isFavorite,
    times: entry.times,
    note: entry.note || null,
    noteSpoilers: entry.noteSpoilers,
    notePublic: entry.notePublic,
    completedAt: entry.completedAt,
    loggedAt: entry.loggedAt,
    minutesPlayed: entry.minutesPlayed,
    rkey: entry.wikidataId,
    syncedAt: entry.syncedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export const getMyEntry = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string() }))
  .handler(async ({ data }): Promise<EntryView | null> => {
    const { userId } = await requireAuth();
    const db = getDb();
    const entry = await getEntry(db, userId, data.wikidataId);
    if (!entry) return null;
    const [work, now] = await Promise.all([
      workFor(db, data.wikidataId),
      knownNow(db, [data.wikidataId]),
    ]);
    return toEntryView(entry, work, now.get(data.wikidataId));
  });

/** The owner has opened the page of a title that had news: see entries.news.ts. */
export const markMySeen = createServerFn({ method: "POST" })
  .validator(z.object({ wikidataId: z.string() }))
  .handler(async ({ data }) => {
    const { userId } = await requireAuth();
    await markSeen(getDb(), userId, data.wikidataId);
    return { ok: true };
  });

export const getMyEntries = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  return catalogOf(getDb(), userId);
});

/** One row of a person's catalog: the entry, with what its title needs to be drawn. */
export type CatalogEntry = Awaited<ReturnType<typeof catalogOf>>[number];

export const getMyTrackedIds = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  return trackedStatuses(getDb(), userId);
});

export const saveMyEntry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      status: z.enum(ENTRY_STATUSES),
      marks: z.nullish(z.array(z.enum(ENTRY_MARKS))),
      rating: z.nullish(ratingSchema),
      isFavorite: z.nullish(z.boolean()),
      times: z.nullish(timesSchema),
      episodeProgress: z.nullish(z.int().check(z.minimum(0), z.maximum(100_000))),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const work = await workFor(db, data.wikidataId);
    if (!work) throw new Error(m.that_title_is_not_in_donguri());
    // The form shows every episode there is, so one that lists none means none are watched.
    const episodic = work.kind === "tv" || work.kind === "podcast";

    const entry = await saveEntry(db, userId, {
      wikidataId: data.wikidataId,
      status: data.status,
      marks: data.marks,
      rating: data.rating,
      isFavorite: data.isFavorite,
      times: data.times?.map((time) => (episodic ? { episodes: {}, ...time } : time)),
      episodeProgress: data.episodeProgress,
    });
    await noteActivity(userId);
    await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
    return { ok: true };
  });

/** "Add" in a list. A title already in the catalog is left alone: see `addEntry`. */
export const addMyEntry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      status: z.enum(ENTRY_STATUSES),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    if (!(await workFor(db, data.wikidataId))) throw new Error(m.that_title_is_not_in_donguri());
    const entry = await addEntry(db, userId, data);
    if (!entry) return { ok: true };
    await noteActivity(userId);
    await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
    return { ok: true };
  });

/**
 * Mark the next episode of a series in the catalog as watched on a day (the reader's today):
 * the "Log next" button, which has the entry's row in front of it and not its whole log.
 */
export const logMyNextEpisode = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      on: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const [existing, work] = await Promise.all([
      getEntry(db, userId, data.wikidataId),
      workFor(db, data.wikidataId),
    ]);
    if (!existing || !work) throw new Error(m.that_title_is_not_in_your());
    // A title counted in volumes moves on by one volume; any other by its next episode.
    const volumes = work.kind !== "tv" && work.kind !== "podcast" ? (work.volumeCount ?? 0) : 0;
    const read = existing.episodeProgress ?? 0;
    const change =
      volumes > 1
        ? read < volumes
          ? nextVolume(read, volumes)
          : null
        : logNextEpisode(existing, await seasonsOf(work), data.on);
    if (!change) return { ok: true };
    // The last volume ends the time under way.
    const last = existing.times.at(-1);
    const times =
      volumes > 1 && change.status === "complete" && last
        ? changeCurrent(existing.times, { done: true, finishedOn: data.on })
        : existing.times;

    const entry = await saveEntry(db, userId, {
      wikidataId: existing.wikidataId,
      marks: existing.marks,
      rating: existing.rating,
      isFavorite: existing.isFavorite,
      times,
      episodeProgress: existing.episodeProgress,
      ...change,
    });
    await noteActivity(userId);
    await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
    return { ok: true };
  });

/** A complete title gone through once more, from anywhere it is listed: see `again`. */
export const goAgain = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      on: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const [existing, work] = await Promise.all([
      getEntry(db, userId, data.wikidataId),
      workFor(db, data.wikidataId),
    ]);
    if (!existing || !work) throw new Error(m.that_title_is_not_in_your());
    if (existing.status !== "complete") return { ok: true };
    const oneSitting = isOneSitting(work.kind, work.volumeCount);
    const entry = await saveEntry(db, userId, {
      ...existing,
      ...again(existing.times, oneSitting, data.on),
      // Back to the first volume. Null would say nothing, and leave the old count on the PDS.
      episodeProgress: existing.episodeProgress === null ? null : 0,
    });
    await noteActivity(userId);
    await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
    return { ok: true };
  });

/**
 * Write the note on an entry. A public one is also a review in the person's AT Protocol
 * account. `reached` is false when that account did not answer: what it holds is then put right
 * at the next sign-in, and the page says so, since a note may still be public there.
 */
export const saveMyNote = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      text: z.string().check(z.maxLength(NOTE_MAX)),
      spoilers: z.boolean(),
      isPublic: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<{ reached: boolean }> => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const before = await getEntry(db, userId, data.wikidataId);
    const entry = await saveNote(db, userId, data.wikidataId, {
      ...data,
      isPublic: data.isPublic && !!did,
    });
    if (!before || !entry) throw new Error(m.that_title_is_not_in_your());
    await noteActivity(userId);
    if (!did || (!before.notePublic && !entry.notePublic)) return { reached: true };
    let reached = false;
    await alsoOnPds(did, async (d) => {
      await pushReview(await getAuthenticatedAgent(d), d, entry);
      reached = true;
    });
    return { reached };
  });

export const removeMyEntry = createServerFn({ method: "POST" })
  .validator(z.object({ wikidataId: z.string() }))
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    await removeEntry(getDb(), userId, data.wikidataId);
    await alsoOnPds(did, async (d) =>
      deleteEntryRecord(await getAuthenticatedAgent(d), d, data.wikidataId),
    );
    return { ok: true };
  });

/** Every entry the person has, as one file: see entries.export.ts. */
export const exportMyEntries = createServerFn({ method: "GET" })
  .validator(z.object({ format: z.enum(EXPORT_FORMATS) }))
  .handler(async ({ data }): Promise<ExportFile> => {
    const { userId } = await requireAuth();
    return exportFile(data.format, await allEntries(getDb(), userId), new Date());
  });

/** Lightweight fingerprint for cache invalidation: count + latest change. */
export const getMyFingerprint = createServerFn({ method: "GET" }).handler(
  async (): Promise<string | null> => {
    const session = await getSessionData();
    return session ? libraryFingerprint(getDb(), session.userId) : null;
  },
);
