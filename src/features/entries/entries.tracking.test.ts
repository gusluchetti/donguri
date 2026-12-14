import { describe, expect, it } from "vitest";
import { lastEpisode, logNextEpisode, markEpisode, nextEpisode } from "./entries.tracking";

const seasons = [
  { seasonNumber: 2, episodeCount: 2 },
  { seasonNumber: 0, episodeCount: 1 },
  { seasonNumber: 1, episodeCount: 3 },
];

describe("nextEpisode", () => {
  it("starts at the first episode of the first season", () => {
    expect(nextEpisode(seasons, {})).toEqual({ season: 1, episode: 1 });
    expect(nextEpisode(seasons, null)).toEqual({ season: 1, episode: 1 });
  });

  it("is the one after the furthest watched, even over a gap", () => {
    expect(nextEpisode(seasons, { "1": { "2": "2026-01-01" } })).toEqual({ season: 1, episode: 3 });
  });

  it("moves on to the next season, with specials last", () => {
    expect(nextEpisode(seasons, { "1": { "3": "2026-01-01" } })).toEqual({ season: 2, episode: 1 });
    expect(nextEpisode(seasons, { "2": { "2": "2026-01-01" } })).toEqual({ season: 0, episode: 1 });
  });

  it("goes back for what was skipped once the last episode is watched", () => {
    const watched = { "0": { "1": "2026-01-01" }, "1": { "1": "2026-01-01" } };
    expect(nextEpisode(seasons, watched)).toEqual({ season: 1, episode: 2 });
  });

  it("is nothing when every episode is watched, or none is listed", () => {
    const all = {
      "0": { "1": "d" },
      "1": { "1": "d", "2": "d", "3": "d" },
      "2": { "1": "d", "2": "d" },
    };
    expect(nextEpisode(seasons, all)).toBeNull();
    expect(nextEpisode([{ seasonNumber: 1, episodeCount: null }], {})).toBeNull();
  });
});

describe("markEpisode", () => {
  it("marks one episode and leaves the rest, and the original, alone", () => {
    const before = { "1": { "1": "2026-01-01" } };
    expect(markEpisode(before, 1, 3, "2026-02-02")).toEqual({
      "1": { "1": "2026-01-01", "3": "2026-02-02" },
    });
    expect(markEpisode(before, 2, 1, "2026-02-02")["2"]).toEqual({ "1": "2026-02-02" });
    expect(markEpisode(null, 1, 1, "2026-02-02")).toEqual({ "1": { "1": "2026-02-02" } });
    expect(before).toEqual({ "1": { "1": "2026-01-01" } });
  });
});

describe("lastEpisode", () => {
  it("is the furthest episode of the furthest season, specials last", () => {
    expect(lastEpisode({ "1": { "1": "d", "9": "d" }, "2": { "3": "d", "2": "d" } })).toEqual({
      season: 2,
      episode: 3,
    });
    expect(lastEpisode({ "0": { "1": "d" }, "4": { "2": "d" } })).toEqual({
      season: 0,
      episode: 1,
    });
  });
  it("is null when nothing is watched", () => {
    expect(lastEpisode({})).toBeNull();
    expect(lastEpisode(null)).toBeNull();
  });
});

describe("logNextEpisode", () => {
  const seasons = [
    { seasonNumber: 1, episodeCount: 2 },
    { seasonNumber: 2, episodeCount: 1 },
  ];
  it("marks the episode after the furthest one, into the next season", () => {
    const entry = {
      replayCount: 0,
      watchedEpisodes: { "1": { "1": "2026-01-01", "2": "2026-01-02" } },
    };
    expect(logNextEpisode(entry, seasons, "2026-01-03")).toEqual({
      status: "done",
      watchedEpisodes: {
        "1": { "1": "2026-01-01", "2": "2026-01-02" },
        "2": { "1": "2026-01-03" },
      },
    });
  });
  it("starts a title nothing was watched of", () => {
    expect(
      logNextEpisode({ replayCount: 0, watchedEpisodes: null }, seasons, "2026-01-03"),
    ).toEqual({
      status: "started",
      watchedEpisodes: { "1": { "1": "2026-01-03" } },
    });
  });
  it("marks in the run being watched and keeps the earlier ones", () => {
    const first = { "1": { "1": "a", "2": "a" }, "2": { "1": "a" } };
    expect(logNextEpisode({ replayCount: 1, watchedEpisodes: first }, seasons, "b")).toEqual({
      status: "started",
      watchedEpisodes: { runs: [first, { "1": { "1": "b" } }] },
    });
  });
  it("is null when every episode is watched", () => {
    const all = { "1": { "1": "a", "2": "a" }, "2": { "1": "a" } };
    expect(logNextEpisode({ replayCount: 0, watchedEpisodes: all }, seasons, "b")).toBeNull();
  });
});
