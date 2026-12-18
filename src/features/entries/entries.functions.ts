/**
 * A user's entries, as the pages use them. Reads and writes `entries` (see entries.data.ts)
 * and gives each row the title and type of its work.
 */
import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { genreRows } from "~/catalog/genres";
import { getDb } from "~/db";
import type { Entry, Work } from "~/db/schema";
import { getAuthenticatedAgent, isSessionExpired } from "~/features/auth/auth.agent";
import { endSession, getSessionData, requireAuth } from "~/features/auth/auth.session";
import {
  allEntries,
  getEntry,
  libraryFingerprint,
  listEntries,
  parseWatchedEpisodes,
  removeEntry,
  saveEntry,
  trackedStatuses,
  workFor,
} from "~/features/entries/entries.data";
import { EXPORT_FORMATS, type ExportFile, exportFile } from "~/features/entries/entries.export";
import { deleteEntryRecord, pushEntry } from "~/features/entries/entries.pds";
import {
  logNextEpisode,
  nextVolume,
  STATUS_ORDER,
  TAG_ORDER,
} from "~/features/entries/entries.tracking";
import { albumCovers, seasonsOf } from "~/features/works/works.data";
import { countryName } from "~/features/works/works.format";
import { mediaTypeOf } from "~/features/works/works.view";
import { yearOf } from "~/lib/partial-date";

/** An entry as the pages use it: with its title and type, which live on the work. */
export type EntryView = ReturnType<typeof toEntryView>;

function toEntryView(entry: Entry, work: Work | null) {
  return {
    id: entry.id,
    userId: entry.userId,
    workWikidataId: entry.wikidataId,
    workTitle: work?.title ?? null,
    mediaType: work ? mediaTypeOf(work.kind) : null,
    animationOrigin: work?.isAnime ? "anime" : null,
    status: entry.status,
    tags: entry.tags,
    rating: entry.rating,
    episodeProgress: entry.episodeProgress,
    isFavorite: entry.isFavorite,
    replayCount: entry.replayCount,
    completedAt: entry.completedAt,
    watchedEpisodes: entry.watchedEpisodes,
    watchedAt: entry.watchedOn,
    rkey: entry.wikidataId,
    syncedAt: entry.syncedAt,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

/**
 * Run a write against the user's PDS after Postgres has it. A PDS that is down must not
 * lose the change (it is sent at the next sign-in); a PDS that has signed the user out
 * signs them out here too.
 */
async function alsoOnPds(did: string | undefined, write: (did: string) => Promise<void>) {
  if (!did) return;
  try {
    await write(did);
  } catch (err) {
    if (isSessionExpired(err)) {
      await endSession();
      throw new Error("SESSION_EXPIRED");
    }
    if (err instanceof Error && err.message === "SESSION_EXPIRED") throw err;
    console.error("[entries] PDS write failed; will retry at next sign-in:", err);
  }
}

export const getMyEntry = createServerFn({ method: "GET" })
  .validator(z.object({ wikidataId: z.string() }))
  .handler(async ({ data }): Promise<EntryView | null> => {
    const { userId } = await requireAuth();
    const db = getDb();
    const entry = await getEntry(db, userId, data.wikidataId);
    return entry ? toEntryView(entry, await workFor(db, data.wikidataId)) : null;
  });

const GENRES_IN_A_ROW = 2;

export const getMyEntries = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  const rows = await listEntries(getDb(), userId);
  // A started series carries its seasons, so "Log next" can show the next episode before the
  // server has answered. A person has a handful of these, so each is looked up on its own.
  const seasonsBySeries = new Map(
    await Promise.all(
      rows
        .filter(
          ({ entry, work }) =>
            entry.status === "started" && (work.kind === "tv" || work.kind === "podcast"),
        )
        .map(async ({ work }) => {
          const seasons = await seasonsOf(work);
          const counts = seasons.map(({ seasonNumber, episodeCount }) => ({
            seasonNumber,
            episodeCount,
          }));
          return [work.wikidataId, counts] as const;
        }),
    ),
  );
  const covers = await albumCovers(rows.map(({ work }) => work));
  return rows.map(({ entry, work }) => ({
    id: entry.id,
    workWikidataId: entry.wikidataId,
    status: entry.status,
    tags: entry.tags,
    rating: entry.rating,
    isFavorite: entry.isFavorite,
    replayCount: entry.replayCount,
    createdAt: entry.createdAt,
    completedAt: entry.completedAt,
    updatedAt: entry.updatedAt,
    workTitle: work.title as string | null,
    mediaType: mediaTypeOf(work.kind) as string | null,
    animationOrigin: work.isAnime ? "anime" : null,
    watchedEpisodes: entry.watchedEpisodes,
    episodeCount: work.episodeCount,
    /** Manga, comics and light novels: how many volumes there are, and how many are read. */
    volumeCount: work.volumeCount,
    episodeProgress: entry.episodeProgress,
    seasons: seasonsBySeries.get(work.wikidataId) ?? null,
    runtimeMinutes: work.runtimeMinutes,
    /** The first two, by name: what a table's column has room for. */
    genres: genreRows(work.genres)
      .slice(0, GENRES_IN_A_ROW)
      .map((genre) => genre.name),
    /** The first two as stored, with a space between: what the poster reads. */
    genre: work.genres.slice(0, 2).join(" ") || null,
    country: work.countries[0] ? countryName(work.countries[0]) : null,
    posterUrl: covers.get(work.id) ?? null,
    startYear: yearOf(work.releaseDate),
  }));
});

/** One row of a person's catalog: the entry, with what its title needs to be drawn. */
export type CatalogEntry = Awaited<ReturnType<typeof getMyEntries>>[number];

export const getMyTrackedIds = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  return trackedStatuses(getDb(), userId);
});

export const saveMyEntry = createServerFn({ method: "POST" })
  .validator(
    z.object({
      wikidataId: z.string().check(z.regex(/^Q\d+$/)),
      status: z.enum(STATUS_ORDER),
      tags: z.nullish(z.array(z.enum(TAG_ORDER))),
      rating: z.nullish(z.int().check(z.minimum(0), z.maximum(100))),
      isFavorite: z.nullish(z.boolean()),
      replayCount: z.nullish(z.int().check(z.minimum(0))),
      watchedAt: z.nullish(z.string().check(z.maxLength(10))),
      episodeProgress: z.nullish(z.int().check(z.minimum(0), z.maximum(100_000))),
      watchedEpisodes: z.optional(z.unknown()),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    if (!(await workFor(db, data.wikidataId))) throw new Error("That title is not in donguri.");

    const entry = await saveEntry(db, userId, {
      wikidataId: data.wikidataId,
      status: data.status,
      tags: data.tags,
      rating: data.rating,
      isFavorite: data.isFavorite,
      replayCount: data.replayCount,
      watchedOn: data.watchedAt,
      // The panel leaves this out when no episode is ticked: store that as "none watched".
      watchedEpisodes: parseWatchedEpisodes(data.watchedEpisodes) ?? {},
      episodeProgress: data.episodeProgress,
    });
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
    if (!existing || !work) throw new Error("That title is not in your catalog.");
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

    const entry = await saveEntry(db, userId, {
      wikidataId: existing.wikidataId,
      tags: existing.tags,
      rating: existing.rating,
      isFavorite: existing.isFavorite,
      replayCount: existing.replayCount,
      watchedOn: existing.watchedOn,
      episodeProgress: existing.episodeProgress,
      ...change,
    });
    await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
    return { ok: true };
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
