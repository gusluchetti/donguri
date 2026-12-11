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
    });
  });

  it("rejects records it cannot store and drops out-of-range ratings", () => {
    expect(fromRecord(remote({ status: "binged" }))).toBeNull();
    expect(fromRecord(remote({ mediaRef: "tt0068646" }))).toBeNull();
    expect(fromRecord(remote({ rating: 900 }))?.rating).toBeNull();
  });
});
