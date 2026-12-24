import { describe, expect, it } from "vitest";
import { countWatchedEpisodes } from "~/features/entries/entries.tracking";
import { inRequests, toFind, toWrite } from "./import";
import { fillGaps, type Known, type Planned, type PlannedRow, planEntry } from "./import.plan";

const row = (over: Partial<PlannedRow> = {}): PlannedRow => ({
  title: "Show",
  year: null,
  kinds: ["tv"],
  ids: [],
  status: "done",
  rating: null,
  times: over.status === "next" ? [] : [{ done: (over.status ?? "done") === "done" }],
  season: null,
  ...over,
});
const show = (...counts: number[]): Known => ({
  kind: "tv",
  volumeCount: null,
  seasons: counts.map((episodeCount, i) => ({ seasonNumber: i + 1, episodeCount, whole: false })),
});

describe("a show from its rows", () => {
  it("is done when each season is, over all their days", () => {
    const planned = planEntry(
      [
        row({
          season: 2,
          watched: 13,
          rating: 70,
          times: [{ done: true, startedOn: "2021-01-01", finishedOn: "2021-02-01" }],
        }),
        row({
          season: 1,
          watched: 12,
          rating: 90,
          times: [{ done: true, startedOn: "2020-01-01", finishedOn: "2020-02-01" }],
        }),
      ],
      show(12, 13),
    );
    expect(planned.status).toBe("done");
    // The season finished last gives the rating.
    expect(planned.rating).toBe(70);
    expect(planned.times).toHaveLength(1);
    expect(planned.times[0]).toMatchObject({ startedOn: "2020-01-01", finishedOn: "2021-02-01" });
    expect(countWatchedEpisodes(planned.times[0].episodes)).toBe(25);
  });

  it("is started while there are seasons left, on no made-up day", () => {
    const planned = planEntry([row({ season: 1, watched: 12, length: 12 })], show(12, 13));
    expect(planned.status).toBe("current");
    expect(planned.times[0].done).toBe(false);
    expect(planned.times[0].episodes?.[1][12]).toBe("");
    expect(planned.times[0].episodes?.[2]).toBeUndefined();
  });

  it("is started when one season is done and the next is planned", () => {
    const rows = [row({ season: 1, watched: 12 }), row({ season: 2, status: "next" })];
    expect(planEntry(rows, show(12, 13)).status).toBe("current");
  });

  it("keeps on hold and dropped as they were read, with the episodes so far", () => {
    const held = planEntry([row({ status: "current", watched: 3, length: 12 })], show(12));
    expect([held.status, countWatchedEpisodes(held.times[0].episodes)]).toEqual(["current", 3]);
    const dropped = planEntry([row({ status: "archive", watched: 3, length: 12 })], show(12));
    expect([dropped.status, dropped.times[0].done]).toEqual(["archive", false]);
  });

  it("spreads one long row over the seasons the catalog has", () => {
    const { status, times } = planEntry([row({ watched: 24, length: 25 })], show(12, 13));
    expect(status).toBe("done");
    expect(Object.keys(times[0].episodes ?? {})).toEqual(["1", "2"]);
  });

  it("counts seasons on in a show that is one run of episodes", () => {
    const run: Known = {
      kind: "tv",
      volumeCount: null,
      seasons: [{ seasonNumber: 1, episodeCount: 25, whole: true }],
    };
    const rows = [
      row({ season: 1, watched: 12, length: 12 }),
      row({ season: 2, watched: 13, length: 13 }),
    ];
    const { status, times } = planEntry(rows, run);
    expect([status, countWatchedEpisodes(times[0].episodes)]).toEqual(["done", 25]);
  });

  it("was gone through again only as often as all of it was", () => {
    const twice = [{ done: true }, { done: true }];
    const once = [{ done: true }];
    const both = [
      row({ season: 1, watched: 12, times: twice }),
      row({ season: 2, watched: 13, times: twice }),
    ];
    expect(planEntry(both, show(12, 13)).times).toHaveLength(2);
    const one = [
      row({ season: 1, watched: 12, times: twice }),
      row({ season: 2, watched: 13, times: once }),
    ];
    expect(planEntry(one, show(12, 13)).times).toHaveLength(1);
  });

  it("is finished when its episodes say so, and not when it was only rated", () => {
    expect(planEntry([row({ watched: 12 })], show(12)).marks).toEqual(["finished"]);
    const rated = planEntry([row({ rating: 80 })], show(12));
    expect([rated.status, rated.marks]).toEqual(["done", []]);
    expect(planEntry([row({ season: 1, watched: 12 })], show(12, 13)).marks).toEqual([]);
  });

  it("takes the days of episodes where the file has them", () => {
    const episodes = { 1: { 1: "2024-01-01", 2: "2024-01-03" } };
    const { status, times } = planEntry([row({ status: "current", times: [], episodes })], show(2));
    expect(status).toBe("done");
    expect(times).toEqual([
      { done: true, startedOn: "2024-01-01", finishedOn: "2024-01-03", episodes },
    ]);
  });
});

describe("anything else from its rows", () => {
  const film: Known = { kind: "movie", volumeCount: null, seasons: [] };
  it("was seen when one list says so and another wants it", () => {
    const rows = [
      row({ status: "next" }),
      row({ rating: 80, times: [{ done: true, rating: 80 }] }),
    ];
    expect(planEntry(rows, film)).toMatchObject({
      status: "done",
      marks: ["finished"],
      rating: 80,
      episodeProgress: null,
    });
  });

  it("counts manga in volumes, all of them once done", () => {
    const manga: Known = { kind: "comic", volumeCount: 27, seasons: [] };
    expect(planEntry([row({ status: "current", watched: 4 })], manga).episodeProgress).toBe(4);
    expect(planEntry([row({ watched: 26 })], manga).episodeProgress).toBe(27);
  });
});

describe("a title already in the catalog", () => {
  const planned: Planned = {
    status: "done",
    marks: ["finished"],
    rating: 80,
    times: [{ done: true }, { done: true, finishedOn: "2020-01-01", rating: 80 }],
    episodeProgress: null,
    isFavorite: false,
    note: "From there",
  };
  it("gains a rating, a note and days where it has none", () => {
    const mine = { status: "done", rating: null, times: [{ done: true }], note: null };
    expect(fillGaps(mine, planned)).toEqual({
      rating: 80,
      note: "From there",
      times: [{ done: true }, { done: true, finishedOn: "2020-01-01", rating: 80 }],
    });
  });

  it("keeps what it has", () => {
    const times = [{ done: true, finishedOn: "2019-05-05", rating: 60 }];
    expect(fillGaps({ status: "done", rating: 60, times, note: "Mine" }, planned)).toBeNull();
    // Its own rating stays on the latest time when only the days are taken.
    const bare = {
      status: "done",
      rating: 60,
      times: [{ done: true, rating: 60 }],
      note: "Mine",
    };
    expect(fillGaps(bare, planned)).toEqual({
      rating: 60,
      note: "Mine",
      times: [{ done: true }, { done: true, finishedOn: "2020-01-01", rating: 60 }],
    });
  });

  it("stays planned, without the file's rating", () => {
    const mine = { status: "next", rating: null, times: [], note: "Mine" };
    expect(fillGaps(mine, planned)).toBeNull();
  });
});

it("sends a note only to be written, and only when notes are wanted", () => {
  const full = row({ note: "Private", rating: 90, times: Array(120).fill({ done: true }) });
  expect(toFind(full)).toMatchObject({ note: undefined, rating: null, times: [] });
  expect(toWrite(full, false).note).toBeUndefined();
  expect(toWrite(full, true).note).toBe("Private");
  // More than the server takes would lose the whole request.
  expect(toWrite(full, true).times).toHaveLength(100);
});

it("never parts the rows of one title over two requests", () => {
  const picks = ["a", "b", "a", "c", "b"].map((id, n) => ({ id, n }));
  const requests = inRequests(picks, 3);
  expect(requests.map((request) => request.map(({ id }) => id).join(""))).toEqual(["aa", "bbc"]);
});
