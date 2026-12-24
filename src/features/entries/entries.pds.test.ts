import type { Agent } from "@atproto/api";
import { describe, expect, it } from "vitest";
import type { Work } from "~/db/schema";
import { at, entry } from "./entries.fixtures";
import {
  COLLECTION,
  deleteAllRecords,
  type EntryRecord,
  fromRecord,
  isOldShape,
  recordDates,
  syncAction,
  toRecord,
} from "./entries.pds";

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
  const work = { title: "The Godfather", kind: "movie", type: "movie" } as Work;

  it("writes the entry and a snapshot of the title", () => {
    expect(toRecord(entry(), work)).toMatchObject({
      $type: "app.donguri.catalog.entry",
      mediaRef: "Q47703",
      status: "done",
      rating: 90,
      isFavorite: true,
      times: [{ done: true }, { done: true, finishedOn: "2024-03-02", rating: 90 }],
      title: "The Godfather",
      kind: "movie",
      type: "movie",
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
      replayCount: 0,
      fromAnotherApp: "kept",
    });
    const record = toRecord(entry({ rating: null, times: [{ done: true }] }), null, previous);
    // Nothing is known here of the episodes: what the record says of them moves to its new place.
    expect(record.times).toEqual([
      { done: true, episodes: [{ season: 1, number: 1, watchedOn: "2020-01-01" }] },
    ]);
    expect(record.fromAnotherApp).toBe("kept");
    expect(record.episodeProgress).toBe(1);
    expect(record.createdAt).toBe("2020-01-01T00:00:00.000Z");
    for (const gone of ["rating", "watchedAt", "watchedEpisodes", "replayCount"]) {
      expect(record).not.toHaveProperty(gone);
    }
  });

  it("writes episode data, and clears it only when the entry says none were watched", () => {
    const episodes = { 1: { 1: "2020-01-01", 2: "2020-01-02" } };
    const written = toRecord(entry({ times: [{ done: false, episodes }] }), null);
    expect(written.times).toEqual([
      {
        done: false,
        episodes: [
          { season: 1, number: 1, watchedOn: "2020-01-01" },
          { season: 1, number: 2, watchedOn: "2020-01-02" },
        ],
      },
    ]);
    const cleared = entry({ times: [{ done: false, episodes: {} }] });
    expect(toRecord(cleared, null, written).times).toEqual([{ done: false }]);
  });

  it("never holds the note, public or not", () => {
    const noted = entry({ note: "For my eyes", notePublic: true });
    expect(JSON.stringify(toRecord(noted, work))).not.toContain("For my eyes");
  });

  it("writes marks only when the entry has some", () => {
    expect(toRecord(entry(), work)).not.toHaveProperty("marks");
    expect(toRecord(entry({ marks: ["finished", "100%"] }), work).marks).toEqual([
      "finished",
      "100%",
    ]);
  });

  it("says how a title is tracked and what it is, and drops the words those replaced", () => {
    const film = { title: "Spirited Away", kind: "movie", type: "anime" } as Work;
    const previous = remote({ mediaType: "movie", animationOrigin: "anime", tags: ["finished"] });
    const record = toRecord(entry(), film, previous);
    expect(record).toMatchObject({ kind: "movie", type: "anime" });
    for (const gone of ["mediaType", "animationOrigin", "tags"]) {
      expect(record).not.toHaveProperty(gone);
    }
  });
});

describe("fromRecord", () => {
  it("reads a record, mapping v1's old status names", () => {
    expect(fromRecord(remote({ status: "watching", rating: 80, isFavorite: true }))).toEqual({
      wikidataId: "Q47703",
      status: "current",
      marks: [],
      rating: 80,
      isFavorite: true,
      times: [{ done: false, rating: 80 }],
      episodeProgress: null,
    });
  });

  it("reads every status name from before the four statuses", () => {
    const read = (status: string, mediaType?: string) => {
      const entry = fromRecord(remote({ status, mediaType }));
      return [entry?.status, entry?.marks];
    };
    expect(read("plan_to_watch")).toEqual(["next", []]);
    expect(read("in_progress")).toEqual(["current", []]);
    expect(read("on_hold")).toEqual(["current", []]);
    expect(read("paused")).toEqual(["current", []]);
    expect(read("dropped")).toEqual(["archive", []]);
    expect(read("completed", "movie")).toEqual(["done", ["finished"]]);
    expect(read("completed", "game")).toEqual(["done", ["finished"]]);
    expect(read("mastered", "game")).toEqual(["done", ["finished", "100%"]]);
  });

  it("reads the words of 2026-12-22 and before as today's", () => {
    const read = (status: string, tags?: unknown, mediaType = "game") => {
      const entry = fromRecord(remote({ status, tags, mediaType, times: [] }));
      return [entry?.status, entry?.marks];
    };
    expect(read("planned")).toEqual(["next", []]);
    expect(read("started")).toEqual(["current", []]);
    expect(read("done", ["mastered", "speedrun", "finished"])).toEqual([
      "done",
      ["finished", "100%"],
    ]);
    expect(read("done")).toEqual(["done", []]);
    // Of anything but a game it said that all of it was seen.
    expect(read("done", undefined, "movie")).toEqual(["done", ["finished"]]);
    expect(read("archived", "finished")).toEqual(["archive", []]);
    // Its times were already listed: no completion moment still means the day is not known.
    const undated = remote({ status: "done", times: [{ done: true }] });
    expect(recordDates(undated).completedAt).toBeNull();
  });

  it("reads the marks it knows from a record with today's names", () => {
    expect(fromRecord(remote({ marks: ["100%", "speedrun", "finished"] }))?.marks).toEqual([
      "finished",
      "100%",
    ]);
    expect(fromRecord(remote({ marks: "finished" }))?.marks).toEqual([]);
    // Done with it, and it does not say that the end was reached.
    expect(fromRecord(remote({ status: "done", kind: "tv" }))?.marks).toEqual([]);
  });

  it("reads complete, which said that all of it was seen, as done and finished", () => {
    const read = (kind: string, marks?: string[]) => {
      const entry = fromRecord(remote({ status: "complete", kind, marks }));
      return [entry?.status, entry?.marks];
    };
    expect(read("tv")).toEqual(["done", ["finished"]]);
    expect(read("movie", ["dub"])).toEqual(["done", ["finished", "dub"]]);
    // A game had a mark of its own for that.
    expect(read("game")).toEqual(["done", []]);
    expect(read("game", ["story"])).toEqual(["done", ["finished"]]);
  });

  it("reads back what it wrote", () => {
    const times = [
      { done: true, startedOn: "2019-01-01", finishedOn: "2019-02-01", rating: 70 },
      { done: false, episodes: { "1": { "1": "2020-01-01", "2": "2020-01-02" } } },
    ];
    expect(fromRecord(toRecord(entry({ times }), null))?.times).toEqual(times);
  });

  it("reads episode data in either of v1's shapes and ignores anything else", () => {
    const season = { "1": { "1": "2020-01-01", "2": "2020-01-02" } };
    const read = (watchedEpisodes: unknown) => fromRecord(remote({ watchedEpisodes }))?.times;
    expect(read(season)).toEqual([{ done: true, episodes: season }]);
    expect(read({ runs: [season, {}] })).toEqual([
      { done: true, episodes: season },
      { done: true, episodes: {} },
    ]);
    expect(read("all of them")).toEqual([{ done: true }]);
    expect(read({ one: { a: 1 } })).toEqual([{ done: true }]);
  });

  it("drops what is not a time, a day or a rating", () => {
    const times = [
      "twice",
      { done: "yes", finishedOn: "spring", rating: 900, episodes: [{ season: "one" }, null] },
      { done: true, finishedOn: "2020-01-01", mood: "good" },
    ];
    expect(fromRecord(remote({ times }))?.times).toEqual([
      { done: false, episodes: {} },
      { done: true, finishedOn: "2020-01-01" },
    ]);
  });

  it("rejects records it cannot store and drops out-of-range ratings", () => {
    expect(fromRecord(remote({ status: "binged" }))).toBeNull();
    expect(fromRecord(remote({ mediaRef: "tt0068646" }))).toBeNull();
    expect(fromRecord(remote({ rating: 900 }))?.rating).toBeNull();
  });
});

describe("deleteAllRecords", () => {
  /** A repository holding `count` entry records, behind the two calls the delete uses. */
  const repository = (count: number, deletes = true) => {
    const kept = new Set<string>(Array.from({ length: count }, (_, i) => `Q${i + 1}`));
    const requests: { collection: string; rkeys: string[] }[] = [];
    const repo = {
      listRecords: async ({ limit, collection }: { limit: number; collection: string }) => ({
        data: {
          records: (collection === COLLECTION ? [...kept] : []).slice(0, limit).map((rkey) => ({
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
    expect(await deleteAllRecords(agent, "did:plc:ann")).toBe(250);
    expect(kept.size).toBe(0);
    expect(requests.map((r) => r.rkeys.length)).toEqual([100, 100, 50]);
    expect(new Set(requests.map((r) => r.collection))).toEqual(new Set([COLLECTION]));
  });

  it("does nothing where there is nothing", async () => {
    const { agent, requests } = repository(0);
    expect(await deleteAllRecords(agent, "did:plc:ann")).toBe(0);
    expect(requests).toEqual([]);
  });

  it("stops, and says so, if the server keeps the records", async () => {
    const { agent } = repository(3, false);
    await expect(deleteAllRecords(agent, "did:plc:ann")).rejects.toThrow();
  });
});

describe("the moments a record carries", () => {
  it("writes when an entry first became done, and leaves it out of one that is not", () => {
    expect(toRecord(entry(), null).completedAt).toBe("2024-03-02T20:00:00.000Z");
    const planned = entry({ status: "next", completedAt: null });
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
    // An import with no day in it: the record says nothing, and neither is a day made up.
    expect(recordDates(toRecord(entry({ completedAt: null }), null)).completedAt).toBeNull();
  });

  it("knows a record in an older shape", () => {
    const record = toRecord(entry(), null);
    expect(isOldShape(record)).toBe(false);
    expect(isOldShape({ ...record, status: "completed" })).toBe(true);
    expect(isOldShape({ ...record, status: "in_progress" })).toBe(true);
    expect(isOldShape({ ...record, status: "complete" })).toBe(true);
    expect(isOldShape({ ...record, status: "current", marks: ["story"] })).toBe(true);
    expect(isOldShape({ ...record, watchedAt: "2020-01-01" })).toBe(true);
    expect(isOldShape({ ...record, kind: "manga", type: "manga" })).toBe(true);
    expect(isOldShape({ ...record, kind: "comic", type: "manga" })).toBe(false);
    // Not ours to rename: a status this app has never written.
    expect(isOldShape({ ...record, status: "someday" })).toBe(false);
  });
});
