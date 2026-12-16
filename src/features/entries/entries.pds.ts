/**
 * AT Protocol side of the library: each entry is also a record in the user's own repository
 * (their PDS), collection `app.donguri.catalog.entry`, record key = the Wikidata QID.
 *
 * Postgres is written first, then the PDS. `entries.synced_at` says whether the PDS has the
 * current version; anything it missed is sent at the next sign-in by `syncEntriesWithPds`.
 */
import type { Agent } from "@atproto/api";
import { eq } from "drizzle-orm";
import { getDb } from "~/db";
import { type Entry, entries, type Work } from "~/db/schema";
import { mediaTypeOf } from "~/features/works/works.view";
import {
  type EntryStatus,
  type EntryTag,
  isEntryStatus,
  markSynced,
  parseTags,
  parseWatchedEpisodes,
  saveEntry,
  workFor,
} from "./entries.data";

export const COLLECTION = "app.donguri.catalog.entry";

/** The fields of a PDS record this app reads. Records may carry more; those are preserved. */
export interface EntryRecord {
  mediaRef: string;
  status: string;
  tags?: unknown;
  rating?: number;
  isFavorite?: boolean;
  replayCount?: number;
  watchedAt?: string;
  watchedEpisodes?: unknown;
  episodeProgress?: number;
  title?: string;
  mediaType?: string;
  animationOrigin?: string;
  createdAt: string;
  updatedAt?: string;
  /** When the entry first became done. Records written before 2026-12-16 do not have it. */
  completedAt?: string;
  [other: string]: unknown;
}

/**
 * Status names from before the four statuses, and v1's before those. A record keeps its old
 * name until its entry is next written, so they are still read.
 */
const LEGACY_STATUS: Record<string, EntryStatus> = {
  plan_to_watch: "planned",
  watching: "started",
  in_progress: "started",
  paused: "started",
  on_hold: "started",
  completed: "done",
  mastered: "done",
  dropped: "archived",
};

/** What an old status name said beyond the status itself: see migration 0036. */
function legacyTags(record: EntryRecord): EntryTag[] {
  if (record.status === "mastered") return ["finished", "mastered"];
  if (record.status === "completed" && record.mediaType === "game") return ["finished"];
  return [];
}

/**
 * The record for an entry. `previous` is what the PDS holds now: fields this app does not
 * model (anything another client added) are carried over.
 *
 * Episode data is carried over too while the entry holds none (null): entries copied in before
 * episodes were stored here must not wipe what v1 wrote to the PDS. An entry that says "no
 * episodes watched" holds `{}`, and that does clear the record.
 */
export function toRecord(entry: Entry, work: Work | null, previous?: EntryRecord): EntryRecord {
  const record: EntryRecord = {
    ...previous,
    $type: COLLECTION,
    mediaRef: entry.wikidataId,
    status: entry.status,
    tags: entry.tags,
    isFavorite: entry.isFavorite,
    replayCount: entry.replayCount,
    createdAt: previous?.createdAt ?? entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
  if (entry.tags.length === 0) delete record.tags;
  if (entry.rating === null) delete record.rating;
  else record.rating = entry.rating;
  if (entry.watchedOn === null) delete record.watchedAt;
  else record.watchedAt = entry.watchedOn;
  if (entry.watchedEpisodes !== null) {
    const runs = "runs" in entry.watchedEpisodes ? entry.watchedEpisodes.runs : null;
    const empty = runs ? runs.length === 0 : Object.keys(entry.watchedEpisodes).length === 0;
    if (empty) delete record.watchedEpisodes;
    else record.watchedEpisodes = entry.watchedEpisodes;
  }
  if (entry.episodeProgress !== null) record.episodeProgress = entry.episodeProgress;
  if (entry.completedAt === null) delete record.completedAt;
  else record.completedAt = entry.completedAt.toISOString();
  if (work) {
    record.title = work.title;
    record.mediaType = mediaTypeOf(work.kind);
    if (work.isAnime) record.animationOrigin = "anime";
  }
  return record;
}

/** A PDS record as entry input, or null when it is not something this app can store. */
export function fromRecord(record: EntryRecord) {
  const status = LEGACY_STATUS[record.status] ?? record.status;
  if (typeof record.mediaRef !== "string" || !/^Q\d+$/.test(record.mediaRef)) return null;
  if (!isEntryStatus(status)) return null;
  const rating =
    typeof record.rating === "number" && record.rating >= 0 && record.rating <= 100
      ? Math.round(record.rating)
      : null;
  return {
    wikidataId: record.mediaRef,
    status,
    tags: record.status in LEGACY_STATUS ? legacyTags(record) : parseTags(record.tags),
    rating,
    isFavorite: record.isFavorite === true,
    replayCount:
      typeof record.replayCount === "number" ? Math.max(0, Math.round(record.replayCount)) : 0,
    watchedOn: typeof record.watchedAt === "string" ? record.watchedAt : null,
    watchedEpisodes: parseWatchedEpisodes(record.watchedEpisodes),
    episodeProgress:
      typeof record.episodeProgress === "number" && record.episodeProgress >= 0
        ? Math.round(record.episodeProgress)
        : null,
  };
}

/**
 * The moments a record carries that are not its last change: when the entry was added and when
 * it first became done. Read when a record is pulled, so an entry that comes back from the PDS
 * (a new device, an account made again) keeps them. Anything that is not a moment is left out.
 */
export function recordDates(record: EntryRecord): { createdAt?: Date; completedAt?: Date } {
  const moment = (value: unknown) => {
    const date = typeof value === "string" ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : undefined;
  };
  return { createdAt: moment(record.createdAt), completedAt: moment(record.completedAt) };
}

/** A record still under a status name from before the four statuses: see LEGACY_STATUS. */
export function hasOldNames(record: EntryRecord): boolean {
  return record.status in LEGACY_STATUS;
}

/** When a record last changed, according to itself. */
export function recordTime(record: EntryRecord): Date {
  const time = new Date(record.updatedAt ?? record.createdAt);
  return Number.isNaN(time.getTime()) ? new Date(0) : time;
}

export type SyncAction = "pull" | "push" | "delete-local" | "none";

/**
 * What to do with one title, given each side's copy. The newer change wins. A local entry
 * that was synced before and is now missing from the PDS was deleted from another app.
 */
export function syncAction(
  local: Pick<Entry, "updatedAt" | "syncedAt"> | undefined,
  remote: EntryRecord | undefined,
): SyncAction {
  if (!local) return remote ? "pull" : "none";
  if (!remote) return local.syncedAt ? "delete-local" : "push";
  const remoteTime = recordTime(remote).getTime();
  const localTime = local.updatedAt.getTime();
  if (remoteTime > localTime) return "pull";
  if (localTime > remoteTime || !local.syncedAt) return "push";
  return "none";
}

function isNotFound(err: unknown): boolean {
  const { error, message } = (err ?? {}) as { error?: string; message?: string };
  return error === "RecordNotFound" || /could not locate record/i.test(message ?? "");
}

async function currentRecord(agent: Agent, did: string, rkey: string) {
  try {
    const res = await agent.com.atproto.repo.getRecord({ repo: did, collection: COLLECTION, rkey });
    return res.data.value as EntryRecord;
  } catch (err) {
    if (isNotFound(err)) return undefined;
    throw err;
  }
}

/** Write one entry to the user's PDS and note that it is in sync. */
export async function pushEntry(
  agent: Agent,
  did: string,
  entry: Entry,
  previous?: EntryRecord,
): Promise<void> {
  const db = getDb();
  const before = previous ?? (await currentRecord(agent, did, entry.wikidataId));
  await agent.com.atproto.repo.putRecord({
    repo: did,
    collection: COLLECTION,
    rkey: entry.wikidataId,
    record: toRecord(entry, await workFor(db, entry.wikidataId), before),
    validate: false, // a PDS cannot validate a lexicon it does not know
  });
  await markSynced(db, entry.id);
}

export async function deleteEntryRecord(agent: Agent, did: string, wikidataId: string) {
  await agent.com.atproto.repo.deleteRecord({
    repo: did,
    collection: COLLECTION,
    rkey: wikidataId,
  });
}

/** How many records a PDS lists, and takes changes to, in one request. */
const PDS_BATCH = 100;
/** Far more requests than any catalog needs; past this something is wrong and the loop stops. */
const MAX_BATCHES = 1000;

/**
 * Remove every entry record from the user's repository: for someone who deletes their account
 * and does not want their catalog left behind there. Returns how many were removed.
 */
export async function deleteAllEntryRecords(agent: Agent, did: string): Promise<number> {
  let removed = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const page = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection: COLLECTION,
      limit: PDS_BATCH,
    });
    const rkeys = page.data.records.flatMap((item) => item.uri.split("/").pop() ?? []);
    if (!rkeys.length) return removed;
    await agent.com.atproto.repo.applyWrites({
      repo: did,
      writes: rkeys.map((rkey) => ({
        $type: "com.atproto.repo.applyWrites#delete",
        collection: COLLECTION,
        rkey,
      })),
    });
    removed += rkeys.length;
  }
  throw new Error("the PDS kept listing records after they were deleted");
}

/**
 * Bring Postgres and the PDS in line, at sign-in: take changes made elsewhere, send what the
 * PDS missed. Local entries are only removed when the full record list was read.
 */
export async function syncEntriesWithPds(agent: Agent, userId: string, did: string) {
  const db = getDb();
  const remote = new Map<string, EntryRecord>();
  let cursor: string | undefined;
  do {
    const page = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection: COLLECTION,
      limit: 100,
      cursor,
    });
    for (const item of page.data.records) {
      const record = item.value as EntryRecord;
      // Only records keyed by their QID are ours to manage.
      if (item.uri.split("/").pop() === record.mediaRef) remote.set(record.mediaRef, record);
    }
    cursor = page.data.cursor;
  } while (cursor);

  const local = new Map(
    (await db.select().from(entries).where(eq(entries.userId, userId))).map((e) => [
      e.wikidataId,
      e,
    ]),
  );
  const counts = { pulled: 0, pushed: 0, removed: 0, skipped: 0, renamed: 0 };

  for (const wikidataId of new Set([...remote.keys(), ...local.keys()])) {
    const mine = local.get(wikidataId);
    const theirs = remote.get(wikidataId);
    const action = syncAction(mine, theirs);
    if (action === "pull" && theirs) {
      const input = fromRecord(theirs);
      if (!input) {
        counts.skipped++;
        continue;
      }
      const saved = await saveEntry(db, userId, input, recordTime(theirs), recordDates(theirs));
      // A record under old names is written back under today's, so other apps read one set.
      if (hasOldNames(theirs)) await pushEntry(agent, did, saved, theirs);
      else await markSynced(db, saved.id);
      counts.pulled++;
    } else if (action === "push" && mine) {
      await pushEntry(agent, did, mine, theirs);
      counts.pushed++;
    } else if (action === "delete-local" && mine) {
      await db.delete(entries).where(eq(entries.id, mine.id));
      counts.removed++;
    } else if (action === "none" && mine && theirs && hasOldNames(theirs)) {
      await pushEntry(agent, did, mine, theirs);
      counts.renamed++;
    }
  }
  return counts;
}
