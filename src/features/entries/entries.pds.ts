/**
 * AT Protocol side of the library: each entry is also a record in the user's own repository
 * (their PDS), collection `app.donguri.catalog.entry`, record key = the Wikidata QID.
 * A note its owner publishes is a second record beside it, in `app.donguri.catalog.review`.
 *
 * Postgres is written first, then the PDS. `entries.synced_at` says whether the PDS has the
 * current version; anything it missed is sent at the next sign-in by `syncEntriesWithPds`.
 */
import type { Agent } from "@atproto/api";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "~/db";
import {
  type Entry,
  entries,
  type Time,
  type WatchedEpisodes,
  type Work,
  works,
} from "~/db/schema";
import type { EntryMark, EntryStatus } from "~/db/words";
import {
  isEntryStatus,
  markSynced,
  NOTE_MAX,
  parseEpisodes,
  parseMarks,
  saveEntry,
  saveNote,
  workFor,
} from "./entries.data";
import { countWatchedEpisodes, type OldTimes, tidyTime, timesFromOld } from "./entries.tracking";

export const COLLECTION = "app.donguri.catalog.entry";
export const REVIEWS = "app.donguri.catalog.review";

/** The fields of a PDS record this app reads. Records may carry more; those are preserved. */
export interface EntryRecord {
  mediaRef: string;
  status: string;
  marks?: unknown;
  rating?: number;
  isFavorite?: boolean;
  times?: unknown;
  episodeProgress?: number;
  title?: string;
  kind?: string;
  type?: string;
  createdAt: string;
  updatedAt?: string;
  /** When the entry first became done. Records written before 2026-12-16 do not have it. */
  completedAt?: string;
  [other: string]: unknown;
}

/** One time through as a record holds it: the episodes as a list, which a schema can describe. */
export interface TimeRecord {
  done: boolean;
  startedOn?: string;
  finishedOn?: string;
  rating?: number;
  episodes?: { season: number; number: number; watchedOn: string }[];
}

/** The fields `times` replaced on 2026-12-22. Still read, and gone once the record is written. */
const OLD_TIME_FIELDS = ["replayCount", "watchedAt", "watchedEpisodes"] as const;
/** The same day's change of words: `marks`, and `kind` with `type`, took the place of these. */
const OLD_WORD_FIELDS = ["tags", "mediaType", "animationOrigin"] as const;

/**
 * The status names before 2026-12-25. A record keeps its own until it is next written. "done"
 * was one of the first of them too, and had the meaning "complete" had after it: all of it.
 */
const OLD_STATUS: Record<string, EntryStatus> = {
  planned: "next",
  started: "current",
  archived: "archive",
  complete: "done",
};
/** Those from before the four statuses, and v1's before those. */
const LEGACY_STATUS: Record<string, EntryStatus> = {
  plan_to_watch: "next",
  watching: "current",
  in_progress: "current",
  paused: "current",
  on_hold: "current",
  completed: "done",
  mastered: "done",
  dropped: "archive",
};
const statusOf = ({ status }: EntryRecord) => LEGACY_STATUS[status] ?? OLD_STATUS[status] ?? status;

const OLD_MARK: Record<string, EntryMark> = { story: "finished", mastered: "100%" };

const hasOldWords = (record: EntryRecord) => OLD_WORD_FIELDS.some((field) => field in record);

/** The marks in a record: today's, those it called tags, or what an old status said as well. */
function marksOf(record: EntryRecord): EntryMark[] {
  const { status } = record;
  if (status === "mastered") return ["finished", "100%"];
  if (status === "completed") return ["finished"];
  if (status in LEGACY_STATUS) return [];
  const named = record.marks ?? record.tags;
  const marks = Array.isArray(named) ? named.map((mark) => OLD_MARK[mark] ?? mark) : [];
  // Only a game had a mark for its ending; of anything else, the status said it.
  const kind = record.kind ?? record.mediaType;
  const wasAll = status === "complete" || (status === "done" && hasOldWords(record));
  return parseMarks(wasAll && kind !== "game" ? [...marks, "finished"] : marks);
}

function timeRecord({ episodes, ...time }: Time): TimeRecord {
  if (countWatchedEpisodes(episodes) === 0) return time;
  return {
    ...time,
    episodes: Object.entries(episodes ?? {}).flatMap(([season, watched]) =>
      Object.entries(watched).map(([number, watchedOn]) => ({
        season: Number(season),
        number: Number(number),
        watchedOn,
      })),
    ),
  };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayOf = (value: unknown) =>
  typeof value === "string" && ISO_DAY.test(value) ? value : undefined;
const ratingOf = (value: unknown) =>
  typeof value === "number" && value >= 0 && value <= 100 ? Math.round(value) : undefined;

/** The most times through, and episodes in one, that are read from a record. */
const MOST_TIMES = 100;
const MOST_EPISODES = 20_000;

function timeFrom(raw: unknown): Time | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { done, startedOn, finishedOn, rating, episodes } = raw as Record<string, unknown>;
  const map: WatchedEpisodes = {};
  for (const item of Array.isArray(episodes) ? episodes.slice(0, MOST_EPISODES) : []) {
    const { season, number, watchedOn } = (item ?? {}) as Record<string, unknown>;
    if (typeof season !== "number" || typeof number !== "number") continue;
    map[season] = { ...map[season], [number]: typeof watchedOn === "string" ? watchedOn : "" };
  }
  return tidyTime({
    done: done === true,
    startedOn: dayOf(startedOn),
    finishedOn: dayOf(finishedOn),
    rating: ratingOf(rating),
    episodes: Array.isArray(episodes) ? (parseEpisodes(map) ?? undefined) : undefined,
  });
}

/** The times through in a record, in today's shape or the one before it. */
function timesOf(record: EntryRecord): Time[] {
  if (Array.isArray(record.times)) {
    return record.times.slice(0, MOST_TIMES).flatMap((raw) => timeFrom(raw) ?? []);
  }
  const { replayCount, watchedAt, watchedEpisodes } = record;
  const runs = (watchedEpisodes as { runs?: unknown } | undefined)?.runs;
  const old: OldTimes = {
    status: statusOf(record),
    rating: ratingOf(record.rating),
    replayCount:
      typeof replayCount === "number"
        ? Math.min(MOST_TIMES - 1, Math.max(0, Math.round(replayCount)))
        : 0,
    watchedOn: dayOf(watchedAt),
    watchedEpisodes: Array.isArray(runs)
      ? { runs: runs.slice(0, MOST_TIMES).map((run) => parseEpisodes(run) ?? {}) }
      : parseEpisodes(watchedEpisodes),
  };
  return timesFromOld(old);
}

/**
 * The record for an entry. `previous` is what the PDS holds now: fields this app does not
 * model (anything another client added) are carried over.
 *
 * Episode data is carried over too while a time through says nothing of it (undefined): an
 * entry that does not know must not wipe what the PDS does. One that says "no episodes watched"
 * holds `{}`, and that does clear the record.
 */
export function toRecord(entry: Entry, work: Work | null, previous?: EntryRecord): EntryRecord {
  const record: EntryRecord = {
    ...previous,
    $type: COLLECTION,
    mediaRef: entry.wikidataId,
    status: entry.status,
    marks: entry.marks,
    isFavorite: entry.isFavorite,
    createdAt: previous?.createdAt ?? entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
  if (entry.marks.length === 0) delete record.marks;
  if (entry.rating === null) delete record.rating;
  else record.rating = entry.rating;
  const known = previous ? timesOf(previous) : [];
  if (entry.times.length) {
    record.times = entry.times.map((time, i) =>
      timeRecord({ ...time, episodes: time.episodes ?? known[i]?.episodes }),
    );
  } else delete record.times;
  if (entry.episodeProgress !== null) record.episodeProgress = entry.episodeProgress;
  if (entry.completedAt === null) delete record.completedAt;
  else record.completedAt = entry.completedAt.toISOString();
  if (work) {
    record.title = work.title;
    record.kind = work.kind;
    record.type = work.type;
  }
  for (const field of [...OLD_TIME_FIELDS, ...OLD_WORD_FIELDS]) delete record[field];
  return record;
}

/** A PDS record as entry input, or null when it is not something this app can store. */
export function fromRecord(record: EntryRecord) {
  const status = statusOf(record);
  if (typeof record.mediaRef !== "string" || !/^Q\d+$/.test(record.mediaRef)) return null;
  if (!isEntryStatus(status)) return null;
  return {
    wikidataId: record.mediaRef,
    status,
    marks: marksOf(record),
    rating: ratingOf(record.rating) ?? null,
    isFavorite: record.isFavorite === true,
    times: timesOf(record),
    episodeProgress:
      typeof record.episodeProgress === "number" && record.episodeProgress >= 0
        ? Math.round(record.episodeProgress)
        : null,
  };
}

/**
 * The moments a record carries that are not its last change: when the entry was added and when
 * it first became done. Read when a record is pulled, so an entry that comes back from the PDS
 * (a new device, an account made again) keeps them. Anything that is not a moment is left out; a
 * record that lists its times and has no `completedAt` was done on a day nobody knows.
 */
export function recordDates(record: EntryRecord): { createdAt?: Date; completedAt?: Date | null } {
  const moment = (value: unknown) => {
    const date = typeof value === "string" ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : undefined;
  };
  const unknown = record.completedAt === undefined && !hasOldTimes(record) ? null : undefined;
  return {
    createdAt: moment(record.createdAt),
    completedAt: moment(record.completedAt) ?? unknown,
  };
}

/** From before a record listed its times: a legacy status name, or the fields they replaced. */
const hasOldTimes = (record: EntryRecord): boolean =>
  record.status in LEGACY_STATUS || OLD_TIME_FIELDS.some((field) => field in record);

/** A record in an older shape or with older words. */
export const isOldShape = (record: EntryRecord): boolean =>
  hasOldTimes(record) ||
  record.status in OLD_STATUS ||
  record.kind === "manga" || // a kind of its own until 2026-12-24
  (Array.isArray(record.marks) && record.marks.includes("story")) ||
  hasOldWords(record);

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

async function currentRecord<T>(
  agent: Agent,
  at: { repo: string; collection: string; rkey: string },
): Promise<T | undefined> {
  try {
    const res = await agent.com.atproto.repo.getRecord(at);
    return res.data.value as T;
  } catch (err) {
    if (isNotFound(err)) return undefined;
    throw err;
  }
}

/** Write one entry to the user's PDS and note that it is in sync. */
export async function pushEntry(agent: Agent, did: string, entry: Entry): Promise<void> {
  const db = getDb();
  const at = { repo: did, collection: COLLECTION, rkey: entry.wikidataId };
  const before = await currentRecord<EntryRecord>(agent, at);
  await agent.com.atproto.repo.putRecord({
    ...at,
    record: toRecord(entry, await workFor(db, entry.wikidataId), before),
    validate: false, // a PDS cannot validate a lexicon it does not know
  });
  await markSynced(db, entry.id);
}

/** Take an entry, and its review if it had one, out of the user's repository. */
export async function deleteEntryRecord(agent: Agent, did: string, wikidataId: string) {
  for (const collection of [COLLECTION, REVIEWS]) {
    await agent.com.atproto.repo.deleteRecord({ repo: did, collection, rkey: wikidataId });
  }
}

/** How many records a PDS lists, and takes changes to, in one request. */
const PDS_BATCH = 100;
/** Far more requests than any catalog needs; past this something is wrong and the loop stops. */
const MAX_BATCHES = 1000;

async function deleteAll(agent: Agent, did: string, collection: string): Promise<number> {
  let removed = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const page = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection,
      limit: PDS_BATCH,
    });
    const rkeys = page.data.records.flatMap((item) => item.uri.split("/").pop() ?? []);
    if (!rkeys.length) return removed;
    await agent.com.atproto.repo.applyWrites({
      repo: did,
      writes: rkeys.map((rkey) => ({
        $type: "com.atproto.repo.applyWrites#delete",
        collection,
        rkey,
      })),
    });
    removed += rkeys.length;
  }
  throw new Error("the PDS kept listing records after they were deleted");
}

/**
 * Remove every entry and review from the user's repository: for someone who deletes their
 * account and does not want their catalog left behind there. Returns how many were removed.
 */
export async function deleteAllRecords(agent: Agent, did: string): Promise<number> {
  return (await deleteAll(agent, did, COLLECTION)) + (await deleteAll(agent, did, REVIEWS));
}

/** Every record of a collection, by its key. */
async function listAll<T>(agent: Agent, did: string, collection: string): Promise<Map<string, T>> {
  const found = new Map<string, T>();
  let cursor: string | undefined;
  do {
    const page = await agent.com.atproto.repo.listRecords({
      repo: did,
      collection,
      limit: PDS_BATCH,
      cursor,
    });
    for (const item of page.data.records) {
      const rkey = item.uri.split("/").pop();
      if (rkey) found.set(rkey, item.value as T);
    }
    cursor = page.data.cursor;
  } while (cursor);
  return found;
}

/** Take these titles' records out of the user's repository, those that are there. */
export async function deleteEntryRecords(agent: Agent, did: string, wikidataIds: string[]) {
  const there = await listAll<EntryRecord>(agent, did, COLLECTION);
  const rkeys = wikidataIds.filter((id) => there.has(id));
  for (let at = 0; at < rkeys.length; at += PDS_BATCH) {
    await agent.com.atproto.repo.applyWrites({
      repo: did,
      writes: rkeys.slice(at, at + PDS_BATCH).map((rkey) => ({
        $type: "com.atproto.repo.applyWrites#delete",
        collection: COLLECTION,
        rkey,
      })),
    });
  }
}

/**
 * What a host lets one account write in an hour is counted in points: 5,000, a new record
 * costing 3 and a changed one 2. A sign-in stays under it, with room for what the person does
 * next; what is left over is not marked as sent, so the next sign-in goes on from there.
 */
const POINTS_A_SYNC = 4000;
const CREATE_POINTS = 3;
const UPDATE_POINTS = 2;

interface Outgoing {
  entry: Entry;
  previous?: EntryRecord;
}

/** A PDS refuses a request over 150 kB; this leaves room for what wraps the records. */
const PDS_BATCH_BYTES = 120_000;

/** Lists of at most a hundred records and `PDS_BATCH_BYTES`; one bigger than that goes alone. */
function inBatches<T extends { value: EntryRecord }>(writes: T[]): T[][] {
  const batches: T[][] = [];
  let room = 0;
  for (const write of writes) {
    const size = Buffer.byteLength(JSON.stringify(write.value));
    const batch = batches.at(-1);
    if (batch && batch.length < PDS_BATCH && size <= room) {
      batch.push(write);
      room -= size;
    } else {
      batches.push([write]);
      room = PDS_BATCH_BYTES - size;
    }
  }
  return batches;
}

/** Write many entries, a batch to a request. Returns how many were sent. */
export async function pushEntries(agent: Agent, did: string, list: Outgoing[]): Promise<number> {
  if (!list.length) return 0;
  const db = getDb();
  let points = 0;
  const affordable = list.filter(({ previous }) => {
    points += previous ? UPDATE_POINTS : CREATE_POINTS;
    return points <= POINTS_A_SYNC;
  });
  const ids = affordable.map(({ entry }) => entry.wikidataId);
  const known = new Map(
    (await db.select().from(works).where(inArray(works.wikidataId, ids))).map((work) => [
      work.wikidataId,
      work,
    ]),
  );
  const writes = affordable.map(({ entry, previous }) => ({
    id: entry.id,
    rkey: entry.wikidataId,
    isNew: !previous,
    value: toRecord(entry, known.get(entry.wikidataId) ?? null, previous),
  }));
  let sent = 0;
  for (const batch of inBatches(writes)) {
    try {
      await agent.com.atproto.repo.applyWrites({
        repo: did,
        validate: false, // a PDS cannot validate a lexicon it does not know
        writes: batch.map(({ rkey, isNew, value }) => ({
          $type: `com.atproto.repo.applyWrites#${isNew ? "create" : "update"}`,
          collection: COLLECTION,
          rkey,
          value,
        })),
      });
    } catch (err) {
      // One record too big for this PDS must not keep the others from it.
      if ((err as { status?: number }).status !== 413) throw err;
      console.error(`[entries] the PDS refused ${batch.length} record(s) as too large`);
      continue;
    }
    const written = batch.map(({ id }) => id);
    await db.update(entries).set({ syncedAt: new Date() }).where(inArray(entries.id, written));
    sent += batch.length;
  }
  return sent;
}

/**
 * Bring Postgres and the PDS in line, at sign-in: take changes made elsewhere, send what the
 * PDS missed. Local entries are only removed when the full record list was read.
 */
export async function syncEntriesWithPds(agent: Agent, userId: string, did: string) {
  const db = getDb();
  const all = await listAll<EntryRecord>(agent, did, COLLECTION);
  // Only records keyed by their QID are ours to manage.
  const remote = new Map([...all].filter(([rkey, record]) => record.mediaRef === rkey));
  const local = new Map(
    (await db.select().from(entries).where(eq(entries.userId, userId))).map((e) => [
      e.wikidataId,
      e,
    ]),
  );
  const counts = { pulled: 0, pushed: 0, removed: 0, skipped: 0, waiting: 0 };
  const outgoing: Outgoing[] = [];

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
      // A record in an older shape is written back in today's, so other apps read one.
      if (isOldShape(theirs)) outgoing.push({ entry: saved, previous: theirs });
      else await markSynced(db, saved.id);
      counts.pulled++;
    } else if (action === "delete-local" && mine) {
      await db.delete(entries).where(eq(entries.id, mine.id));
      counts.removed++;
    } else if (mine && (action === "push" || (theirs && isOldShape(theirs)))) {
      outgoing.push({ entry: mine, previous: theirs });
    }
  }
  counts.pushed = await pushEntries(agent, did, outgoing);
  counts.waiting = outgoing.length - counts.pushed;
  return counts;
}

/** A published note, as it is in its owner's repository. */
export interface ReviewRecord {
  mediaRef: string;
  text: string;
  spoilers: boolean;
  rating?: number;
  title?: string;
  type?: string;
  createdAt: string;
  updatedAt?: string;
  [other: string]: unknown;
}

export function toReview(entry: Entry, work: Work | null, previous?: ReviewRecord): ReviewRecord {
  const record: ReviewRecord = {
    ...previous,
    $type: REVIEWS,
    mediaRef: entry.wikidataId,
    text: entry.note ?? "",
    spoilers: entry.noteSpoilers,
    createdAt: previous?.createdAt ?? entry.updatedAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
  if (entry.rating === null) delete record.rating;
  else record.rating = entry.rating;
  if (work) {
    record.title = work.title;
    record.type = work.type;
  }
  delete record.mediaType;
  return record;
}

/** Whether a review on the PDS already says what the entry's note does, in today's words. */
export const sameReview = (entry: Entry, record: ReviewRecord): boolean =>
  !("mediaType" in record) &&
  record.text === entry.note &&
  record.spoilers === entry.noteSpoilers &&
  (record.rating ?? null) === entry.rating;

/** Put an entry's note on the PDS as a review, or take it down: what `notePublic` says. */
export async function pushReview(agent: Agent, did: string, entry: Entry): Promise<void> {
  const at = { repo: did, collection: REVIEWS, rkey: entry.wikidataId };
  if (!entry.notePublic) {
    await agent.com.atproto.repo.deleteRecord(at);
    return;
  }
  const previous = await currentRecord<ReviewRecord>(agent, at);
  if (previous && sameReview(entry, previous)) return;
  const work = await workFor(getDb(), entry.wikidataId);
  await agent.com.atproto.repo.putRecord({
    ...at,
    record: toReview(entry, work, previous),
    validate: false,
  });
}

/**
 * Bring the reviews on the PDS in line with the notes here, at sign-in, after the entries. The
 * notes here decide: one that is not public is taken down, whatever a failed request left
 * behind. A review of a title with no note here (a new account) is read back as a public note.
 */
export async function syncReviewsWithPds(agent: Agent, userId: string, did: string) {
  const db = getDb();
  const remote = await listAll<ReviewRecord>(agent, did, REVIEWS);
  const mine = await db.select().from(entries).where(eq(entries.userId, userId));
  const counts = { pushed: 0, removed: 0, pulled: 0 };
  for (const entry of mine) {
    const theirs = remote.get(entry.wikidataId);
    const hadNote = entry.note !== null;
    if (entry.notePublic ? !theirs || !sameReview(entry, theirs) : theirs && hadNote) {
      await pushReview(agent, did, entry);
      counts[entry.notePublic ? "pushed" : "removed"]++;
    } else if (theirs && !hadNote && typeof theirs.text === "string") {
      await saveNote(
        db,
        userId,
        entry.wikidataId,
        {
          text: theirs.text.slice(0, NOTE_MAX),
          spoilers: theirs.spoilers === true,
          isPublic: true,
        },
        entry.updatedAt,
      );
      counts.pulled++;
    }
  }
  return counts;
}
