import { describe, expect, it } from "vitest";
import { ENTRY_MARKS, MARKS_OF } from "~/db/words";
import {
  again,
  availableMarks,
  changeCurrent,
  episodesChanged,
  lastEpisode,
  logNextEpisode,
  markEpisode,
  marksAfterEnd,
  markThroughEpisode,
  newestRating,
  nextEpisode,
  nextVolume,
  shownMarks,
  timesAfterStatus,
  timesDone,
  timesFromOld,
  timesHistory,
  toggleMark,
  volumesRead,
} from "./entries.tracking";

describe("marks", () => {
  it("are finished for every kind, and more for some", () => {
    expect(availableMarks("movie")).toEqual(["finished", "theater", "dub"]);
    expect(availableMarks("comic")).toEqual(["finished"]);
    expect(availableMarks(null)).toEqual(["finished"]);
    expect(new Set(["finished", ...Object.values(MARKS_OF).flat()])).toEqual(new Set(ENTRY_MARKS));
  });

  it("turn on and off apart from each other, but for a game's ending and all of it", () => {
    expect(toggleMark(["theater"], "dub")).toEqual(["theater", "dub"]);
    expect(toggleMark(["theater", "dub"], "theater")).toEqual(["dub"]);
    expect(toggleMark([], "100%")).toEqual(["finished", "100%"]);
    expect(toggleMark(["finished", "100%"], "finished")).toEqual([]);
  });

  it("are all named in a list, except a Finished that goes without saying", () => {
    expect(shownMarks(["finished", "theater", "dub"], true)).toEqual(["Theater", "Dub"]);
    expect(shownMarks(["finished", "100%"], false)).toEqual(["100%"]);
    expect(shownMarks(["finished"], false)).toEqual(["Finished"]);
  });

  it("say finished when the end is reached, and not when that was a slip", () => {
    const once = [{ done: true }];
    expect(marksAfterEnd(["dub"], once, false, true)).toEqual(["finished", "dub"]);
    expect(marksAfterEnd(["finished", "dub"], [{ done: false }], true, false)).toEqual(["dub"]);
    // Taken off by hand, it stays off while nothing new is reached.
    expect(marksAfterEnd([], once, true, true)).toEqual([]);
    // Finished an earlier time, whatever becomes of this one.
    const again = [{ done: true }, { done: false }];
    expect(marksAfterEnd(["finished"], again, true, false)).toEqual(["finished"]);
  });
});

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

describe("an episode watched on a day nobody knows", () => {
  const seasons = [{ seasonNumber: 1, episodeCount: 3 }];
  it("is watched, and keeps no day when others are marked", () => {
    const watched = { "1": { "1": "", "2": "" } };
    expect(nextEpisode(seasons, watched)).toEqual({ season: 1, episode: 3 });
    expect(markThroughEpisode(watched, 1, 3, "2026-01-01")).toEqual({
      "1": { "1": "", "2": "", "3": "2026-01-01" },
    });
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
      marks: [],
      times: [{ done: false, episodes: { "1": { "1": "2026-01-01", "2": "2026-01-02" } } }],
    };
    expect(logNextEpisode(entry, seasons, "2026-01-03")).toEqual({
      status: "done",
      marks: ["finished"],
      times: [
        {
          done: true,
          finishedOn: "2026-01-03",
          episodes: {
            "1": { "1": "2026-01-01", "2": "2026-01-02" },
            "2": { "1": "2026-01-03" },
          },
        },
      ],
    });
  });
  it("starts a title nothing was watched of", () => {
    expect(logNextEpisode({ times: [], marks: [] }, seasons, "2026-01-03")).toEqual({
      status: "current",
      marks: [],
      times: [{ done: false, startedOn: "2026-01-03", episodes: { "1": { "1": "2026-01-03" } } }],
    });
  });
  it("marks in the time under way and keeps the earlier ones", () => {
    const first = { done: true, episodes: { "1": { "1": "a", "2": "a" }, "2": { "1": "a" } } };
    const times = [first, { done: false, startedOn: "a" }];
    expect(logNextEpisode({ times, marks: ["finished"] }, seasons, "b")).toEqual({
      status: "current",
      marks: ["finished"],
      times: [first, { done: false, startedOn: "a", episodes: { "1": { "1": "b" } } }],
    });
  });
  it("is null when every episode is watched", () => {
    const all = { "1": { "1": "a", "2": "a" }, "2": { "1": "a" } };
    expect(
      logNextEpisode({ times: [{ done: true, episodes: all }], marks: [] }, seasons, "b"),
    ).toBeNull();
  });
});

describe("volumesRead", () => {
  it("starts a title at its first volume and finishes it at its last", () => {
    expect(volumesRead(1, 30, null, 0)).toEqual({ count: 1, status: "current" });
    expect(volumesRead(1, 30, "next", 0)).toEqual({ count: 1, status: "current" });
    expect(volumesRead(30, 30, "current", 29)).toEqual({ count: 30, status: "done" });
  });

  it("keeps the count within the volumes there are", () => {
    expect(volumesRead(99, 30, "current", 1).count).toBe(30);
    expect(volumesRead(-3, 30, "current", 1).count).toBe(0);
    expect(volumesRead(Number.NaN, 30, "current", 1).count).toBe(0);
  });

  it("leaves an archived title archived, and reopens a done one whose count is taken back", () => {
    expect(volumesRead(4, 30, "archive", 3)).toEqual({ count: 4, status: "archive" });
    expect(volumesRead(29, 30, "done", 30)).toEqual({ count: 29, status: "current" });
  });

  it("leaves a title that was done partway done", () => {
    expect(volumesRead(4, 30, "done", 3)).toEqual({ count: 4, status: "done" });
  });

  it("moves on by one from a list, and finishes it at the last", () => {
    const entry = { episodeProgress: 28, times: [{ done: false }], marks: [] };
    expect(nextVolume(entry, 30)).toEqual({ status: "current", episodeProgress: 29, marks: [] });
    expect(nextVolume({ ...entry, episodeProgress: 29 }, 30)).toEqual({
      status: "done",
      episodeProgress: 30,
      marks: ["finished"],
    });
  });
});

describe("timesAfterStatus", () => {
  const today = "2026-01-10";
  const once = [{ done: true, finishedOn: "2019-01-01", rating: 80 }];

  it("starts and ends the first time through, with the days", () => {
    const started = timesAfterStatus([], "next", "current", today);
    expect(started).toEqual([{ done: false, startedOn: today }]);
    expect(timesAfterStatus(started, "current", "done", today)).toEqual([
      { done: true, startedOn: today, finishedOn: today },
    ]);
  });

  it("makes up no day for a title added as done", () => {
    expect(timesAfterStatus([], null, "done", today)).toEqual([{ done: true }]);
  });

  it("corrects done back to current without counting another time", () => {
    const back = timesAfterStatus(once, "done", "current", today);
    expect(timesDone(back)).toBe(0);
    // The day it was finished comes back with it; one stamped today, by the same slip, does not.
    expect(timesAfterStatus(back, "current", "done", today)).toEqual(once);
    const slip = [{ done: true, finishedOn: today }];
    expect(timesAfterStatus(slip, "done", "current", today)).toEqual([{ done: false }]);
  });

  it("dates the last episode of a series opened again on the day it is watched", () => {
    const seasons = [{ episodeCount: 1 }];
    const open = timesAfterStatus(once, "done", "current", today);
    const change = { status: "current", times: open };
    expect(episodesChanged(change, { "1": { "1": today } }, seasons, today).times).toMatchObject([
      { done: true, finishedOn: today },
    ]);
  });

  it("counts a new time for a title that is next again", () => {
    expect(timesAfterStatus(once, "done", "next", today)).toEqual(once);
    expect(timesAfterStatus(once, "next", "current", today)).toEqual([
      ...once,
      { done: false, startedOn: today },
    ]);
    expect(timesDone(timesAfterStatus(once, "next", "done", today))).toBe(2);
  });

  it("takes back a time that was opened by mistake, not one that holds episodes", () => {
    const empty = [{ done: false, startedOn: today }];
    expect(timesAfterStatus(empty, "current", "next", today)).toEqual([]);
    const some = [{ done: false, episodes: { "1": { "1": today } } }];
    expect(timesAfterStatus(some, "current", "next", today)).toEqual(some);
    const dated = [{ done: false, startedOn: "2025-12-01" }];
    expect(timesAfterStatus(dated, "current", "next", today)).toEqual(dated);
  });

  it("leaves the times alone when a title goes to the archive or back", () => {
    expect(timesAfterStatus(once, "done", "archive", today)).toEqual(once);
    expect(timesAfterStatus(once, "archive", "done", today)).toEqual(once);
  });
});

describe("again", () => {
  const once = [{ done: true, rating: 80 }];
  it("is one press for a title taken in at one go, and a fresh start for any other", () => {
    expect(again(once, true, "2026-01-10")).toEqual({
      status: "done",
      times: [...once, { done: true, finishedOn: "2026-01-10" }],
    });
    expect(again(once, false, "2026-01-10")).toEqual({
      status: "current",
      times: [...once, { done: false, startedOn: "2026-01-10" }],
    });
  });
  it("keeps the title's rating until the new time has one", () => {
    const { times } = again(once, true, "2026-01-10");
    expect(newestRating(times)).toBe(80);
    expect(newestRating(changeCurrent(times, { rating: 60 }))).toBe(60);
  });
});

describe("episodesChanged", () => {
  const seasons = [{ episodeCount: 2 }];
  const one = { "1": { "1": "a" } };
  it("leaves a title set to done or archived by hand as it is", () => {
    const times = [{ done: true }];
    expect(episodesChanged({ status: "done", times }, one, seasons, "b").status).toBe("done");
    const archived = episodesChanged({ status: "archive", times: [] }, one, seasons, "b");
    expect(archived.status).toBe("archive");
  });
  it("starts a planned title", () => {
    expect(episodesChanged({ status: "next", times: [] }, one, seasons, "b").status).toBe(
      "current",
    );
  });
});

describe("timesHistory", () => {
  it("says the years, and the last weeks in words, once there are two", () => {
    const times = ["2019-02-01", "2023-05-01", "2026-01-08"].map((finishedOn) => ({
      done: true,
      finishedOn,
    }));
    expect(timesHistory(times, "2026-01-10")).toEqual(["2019", "2023", "this week"]);
    expect(timesHistory(times, "2026-01-08").at(-1)).toBe("today");
    expect(timesHistory(times.slice(0, 1), "2026-01-10")).toEqual([]);
  });
});

describe("timesFromOld", () => {
  const run = { "1": { "1": "2024-01-01" } };
  it("gives the day and the rating to the last time", () => {
    expect(
      timesFromOld({ status: "done", rating: 90, replayCount: 1, watchedOn: "2024-03-02" }),
    ).toEqual([{ done: true }, { done: true, finishedOn: "2024-03-02", rating: 90 }]);
  });
  it("reads episodes in either old shape, the last run being the open one", () => {
    expect(timesFromOld({ status: "current", watchedEpisodes: run })).toEqual([
      { done: false, episodes: run },
    ]);
    expect(timesFromOld({ status: "current", watchedEpisodes: { runs: [run, {}] } })).toEqual([
      { done: true, episodes: run },
      { done: false, episodes: {} },
    ]);
  });
  it("has nothing for a title only planned", () => {
    expect(timesFromOld({ status: "next", watchedEpisodes: {} })).toEqual([]);
  });
});
