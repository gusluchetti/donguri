import type { Agent } from "@atproto/api";
import { describe, expect, it } from "vitest";
import type { Entry, Work } from "~/db/schema";
import {
  COLLECTION,
  deleteAllEntryRecords,
  type EntryRecord,
  fromRecord,
  hasOldNames,
  recordDates,
  syncAction,
  toRecord,
} from "./entries.pds";

const at = (iso: string) => new Date(iso);
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "01",
  userId: "u",
  wikidataId: "Q47703",
  status: "done",
  tags: [],
  rating: 90,
  isFavorite: true,
  replayCount: 2,
  watchedOn: "2024-03-02",
  watchedEpisodes: null,
  episodeProgress: null,
  completedAt: at("2024-03-02T20:00:00Z"),
  syncedAt: null,
  createdAt: at("2024-03-01T10:00:00Z"),
  updatedAt: at("2024-03-02T20:00:00Z"),
  ...over,
});
const remote = (over: Partial<EntryRecord> = {}): EntryRecord => ({
  mediaRef: "Q47703",
  status: "done",
  createdAt: "2024-03-01T10:00:00.000Z",
  updatedAt: "2024-03-02T20:00:00.000Z",
  ...over,
});

describe("syncAction", () => {
  const synced = { updatedAt: at("2024-03-02T20:00:00Z"), syncedAt: at("2024-03-02T20:00:01Z") };

  it("takes a record that only the PDS has", () => {
    expect(syncAction(undefined, remote())).toBe("pull");
  });

  it("sends an entry the PDS never received", () => {
    expect(syncAction({ ...synced, syncedAt: null }, undefined)).toBe("push");
  });

  it("removes an entry that was synced and has since been deleted elsewhere", () => {
    expect(syncAction(synced, undefined)).toBe("delete-local");
  });

  it("lets the newer side win", () => {
    expect(syncAction(synced, remote({ updatedAt: "2024-03-05T00:00:00.000Z" }))).toBe("pull");
    expect(syncAction(synced, remote({ updatedAt: "2024-03-01T00:00:00.000Z" }))).toBe("push");
  });

  it("does nothing when both sides agree", () => {
    expect(syncAction(synced, remote())).toBe("none");
  });

  it("re-sends when the times agree but the last write never reached the PDS", () => {
    expect(syncAction({ ...synced, syncedAt: null }, remote())).toBe("push");
  });
});

describe("toRecord", () => {
  const work = { title: "The Godfather", kind: "movie", isAnime: false } as Work;

  it("writes the entry and a snapshot of the title", () => {
    expect(toRecord(entry(), work)).toMatchObject({
      $type: "app.donguri.catalog.entry",
      mediaRef: "Q47703",
      status: "done",
      rating: 90,
      isFavorite: true,
      replayCount: 2,
      watchedAt: "2024-03-02",
      title: "The Godfather",
      mediaType: "movie",
      createdAt: "2024-03-01T10:00:00.000Z",
      updatedAt: "2024-03-02T20:00:00.000Z",
    });
  });

  it("keeps fields it does not model and the record's original creation time", () => {
    const previous = remote({
      createdAt: "2020-01-01T00:00:00.000Z",
      watchedEpisodes: { 1: { 1: "2020-01-01" } },
      episodeProgress: 1,
      rating: 50,
      watchedAt: "2020-01-01",
    });
    const record = toRecord(entry({ rating: null, watchedOn: null }), null, previous);
    expect(record.watchedEpisodes).toEqual({ 1: { 1: "2020-01-01" } });
    expect(record.episodeProgress).toBe(1);
    expect(record.createdAt).toBe("2020-01-01T00:00:00.000Z");
    expect(record).not.toHaveProperty("rating");
    expect(record).not.toHaveProperty("watchedAt");
  });

  it("writes episode data, and clears it only when the entry says none were watched", () => {
    const previous = remote({ watchedEpisodes: { 1: { 1: "2020-01-01" } }, episodeProgress: 1 });
    const watched = { 1: { 1: "2020-01-01", 2: "2020-01-02" } };
    const written = toRecord(
      entry({ watchedEpisodes: watched, episodeProgress: 2 }),
      null,
      previous,
    );
    expect(written).toMatchObject({ watchedEpisodes: watched, episodeProgress: 2 });
    expect(toRecord(entry({ watchedEpisodes: {} }), null, previous)).not.toHaveProperty(
      "watchedEpisodes",
    );
  });

  it("writes tags only when the entry has some", () => {
    expect(toRecord(entry(), work)).not.toHaveProperty("tags");
    expect(toRecord(entry({ tags: ["finished", "mastered"] }), work).tags).toEqual([
      "finished",
      "mastered",
    ]);
  });

  it("names a series the way v1 records did", () => {
    const series = { title: "Breaking Bad", kind: "tv", isAnime: false } as Work;
    expect(toRecord(entry(), series).mediaType).toBe("tv_series");
  });
});

describe("fromRecord", () => {
  it("reads a record, mapping v1's old status names", () => {
    expect(fromRecord(remote({ status: "watching", rating: 80, isFavorite: true }))).toEqual({
      wikidataId: "Q47703",
      status: "started",
      tags: [],
      rating: 80,
      isFavorite: true,
      replayCount: 0,
      watchedOn: null,
      watchedEpisodes: null,
      episodeProgress: null,
    });
  });

  it("reads every status name from before the four statuses", () => {
    const read = (status: string, mediaType?: string) => {
      const entry = fromRecord(remote({ status, mediaType }));
      return [entry?.status, entry?.tags];
    };
    expect(read("plan_to_watch")).toEqual(["planned", []]);
    expect(read("in_progress")).toEqual(["started", []]);
    expect(read("on_hold")).toEqual(["started", []]);
    expect(read("paused")).toEqual(["started", []]);
    expect(read("dropped")).toEqual(["archived", []]);
    expect(read("completed", "movie")).toEqual(["done", []]);
    expect(read("completed", "game")).toEqual(["done", ["finished"]]);
    expect(read("mastered", "game")).toEqual(["done", ["finished", "mastered"]]);
  });

  it("reads the tags it knows from a record with today's names", () => {
    expect(fromRecord(remote({ tags: ["mastered", "speedrun", "finished"] }))?.tags).toEqual([
      "finished",
      "mastered",
    ]);
    expect(fromRecord(remote({ tags: "finished" }))?.tags).toEqual([]);
  });

  it("reads episode data in either of v1's shapes and ignores anything else", () => {
    const season = { "1": { "1": "2020-01-01", "2": "2020-01-02" } };
    expect(fromRecord(remote({ watchedEpisodes: season, episodeProgress: 2 }))).toMatchObject({
      watchedEpisodes: season,
      episodeProgress: 2,
    });
    expect(
      fromRecord(remote({ watchedEpisodes: { runs: [season, {}] } }))?.watchedEpisodes,
    ).toEqual({ runs: [season, {}] });
    expect(fromRecord(remote({ watchedEpisodes: "all of them" }))?.watchedEpisodes).toBeNull();
    expect(fromRecord(remote({ watchedEpisodes: { one: { a: 1 } } }))?.watchedEpisodes).toBeNull();
  });

  it("rejects records it cannot store and drops out-of-range ratings", () => {
    expect(fromRecord(remote({ status: "binged" }))).toBeNull();
    expect(fromRecord(remote({ mediaRef: "tt0068646" }))).toBeNull();
    expect(fromRecord(remote({ rating: 900 }))?.rating).toBeNull();
  });
});

describe("deleteAllEntryRecords", () => {
  /** A repository holding `count` entry records, behind the two calls the delete uses. */
  const repository = (count: number, deletes = true) => {
    const kept = new Set(Array.from({ length: count }, (_, i) => `Q${i + 1}`));
    const requests: { collection: string; rkeys: string[] }[] = [];
    const repo = {
      listRecords: async ({ limit }: { limit: number }) => ({
        data: {
          records: [...kept].slice(0, limit).map((rkey) => ({
            uri: `at://did:plc:ann/${COLLECTION}/${rkey}`,
          })),
        },
      }),
      applyWrites: async ({
        writes,
      }: {
        writes: { $type: string; collection: string; rkey: string }[];
      }) => {
        requests.push({ collection: writes[0].collection, rkeys: writes.map((w) => w.rkey) });
        expect(writes.every((w) => w.$type === "com.atproto.repo.applyWrites#delete")).toBe(true);
        if (deletes) for (const write of writes) kept.delete(write.rkey);
      },
    };
    return { agent: { com: { atproto: { repo } } } as unknown as Agent, kept, requests };
  };

  it("removes every record, a hundred at a time, and only from our collection", async () => {
    const { agent, kept, requests } = repository(250);
    expect(await deleteAllEntryRecords(agent, "did:plc:ann")).toBe(250);
    expect(kept.size).toBe(0);
    expect(requests.map((r) => r.rkeys.length)).toEqual([100, 100, 50]);
    expect(new Set(requests.map((r) => r.collection))).toEqual(new Set([COLLECTION]));
  });

  it("does nothing where there is nothing", async () => {
    const { agent, requests } = repository(0);
    expect(await deleteAllEntryRecords(agent, "did:plc:ann")).toBe(0);
    expect(requests).toEqual([]);
  });

  it("stops, and says so, if the server keeps the records", async () => {
    const { agent } = repository(3, false);
    await expect(deleteAllEntryRecords(agent, "did:plc:ann")).rejects.toThrow();
  });
});

describe("the moments a record carries", () => {
  it("writes when an entry first became done, and leaves it out of one that is not", () => {
    expect(toRecord(entry(), null).completedAt).toBe("2024-03-02T20:00:00.000Z");
    const planned = entry({ status: "planned", completedAt: null });
    // Not done any more: what an earlier write left in the record goes too.
    expect(
      toRecord(planned, null, { ...toRecord(entry(), null), completedAt: "2024-03-02T20:00:00Z" }),
    ).not.toHaveProperty("completedAt");
  });

  it("reads added and first done back, and nothing from what is not a moment", () => {
    expect(recordDates(toRecord(entry(), null))).toEqual({
      createdAt: at("2024-03-01T10:00:00Z"),
      completedAt: at("2024-03-02T20:00:00Z"),
    });
    const odd = { mediaRef: "Q1", status: "done", createdAt: "last week", completedAt: 5 };
    expect(recordDates(odd as unknown as EntryRecord)).toEqual({
      createdAt: undefined,
      completedAt: undefined,
    });
  });

  it("knows a record under a status name from before the four statuses", () => {
    const record = toRecord(entry(), null);
    expect(hasOldNames(record)).toBe(false);
    expect(hasOldNames({ ...record, status: "completed" })).toBe(true);
    expect(hasOldNames({ ...record, status: "in_progress" })).toBe(true);
    // Not ours to rename: a status this app has never written.
    expect(hasOldNames({ ...record, status: "someday" })).toBe(false);
  });
});
