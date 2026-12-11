import { describe, expect, it } from "vitest";
import type { Entry, Work } from "~/db/schema";
import { type EntryRecord, fromRecord, syncAction, toRecord } from "./entries.pds";

const at = (iso: string) => new Date(iso);
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "01",
  userId: "u",
  wikidataId: "Q47703",
  status: "completed",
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
  status: "completed",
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
      status: "completed",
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

  it("names a series the way v1 records did", () => {
    const series = { title: "Breaking Bad", kind: "tv", isAnime: false } as Work;
    expect(toRecord(entry(), series).mediaType).toBe("tv_series");
  });
});

describe("fromRecord", () => {
  it("reads a record, mapping v1's old status names", () => {
    expect(fromRecord(remote({ status: "watching", rating: 80, isFavorite: true }))).toEqual({
      wikidataId: "Q47703",
      status: "in_progress",
      rating: 80,
      isFavorite: true,
      replayCount: 0,
      watchedOn: null,
      watchedEpisodes: null,
      episodeProgress: null,
    });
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
