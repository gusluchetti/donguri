import { describe, expect, it } from "vitest";
import {
  averageRating,
  daysToFinish,
  doneIn,
  episodesIn,
  genreFigures,
  kindCounts,
  monthFigures,
  ratingCounts,
  softened,
  yearsDone,
} from "./entries.stats";
import type { Time } from "./entries.tracking";

describe("kindCounts", () => {
  it("counts an animated series as anime, not TV", () => {
    expect(
      kindCounts([
        { mediaType: "tv_series", animationOrigin: null },
        { mediaType: "tv_series", animationOrigin: "anime" },
        { mediaType: "movie", animationOrigin: null },
        { mediaType: "movie", animationOrigin: null },
        { mediaType: null, animationOrigin: null },
      ]),
    ).toEqual({ tv_series: 1, anime: 1, movie: 2 });
  });
});

describe("ratingCounts", () => {
  it("has a count for every rating from 0 to 100 and skips the unrated", () => {
    const counts = ratingCounts([{ rating: 87 }, { rating: 87 }, { rating: 0 }, { rating: null }]);
    expect(counts).toHaveLength(101);
    expect(counts[87]).toBe(2);
    expect(counts[0]).toBe(1);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(3);
  });
});

describe("averageRating", () => {
  it("is the rounded mean of what is rated", () => {
    expect(averageRating([{ rating: 80 }, { rating: 91 }, { rating: null }])).toBe(86);
  });
  it("is null when nothing is rated", () => {
    expect(averageRating([{ rating: null }])).toBeNull();
  });
});

const times = (...finished: (string | undefined)[]) =>
  finished.map((finishedOn) => ({ done: true, ...(finishedOn && { finishedOn }) }));

describe("doneIn", () => {
  it("goes by the day a title was finished, else the day it was marked done", () => {
    const marked = { times: times(undefined), completedAt: "2026-03-01T10:00:00Z" };
    const logged = { times: times("2019-05-04"), completedAt: "2026-03-01T10:00:00Z" };
    const twice = { times: times("2019-05-04", "2026-01-01"), completedAt: "2026-03-01T10:00:00Z" };
    const open = { times: [{ done: false }], completedAt: null };
    expect(doneIn([marked, logged, twice, open], 2026)).toEqual([marked, twice]);
    expect(doneIn([marked, logged, twice, open], 2019)).toEqual([logged, twice]);
    expect(yearsDone([marked, logged, twice, open])).toEqual([2026, 2019]);
  });
});

describe("genreFigures", () => {
  it("counts each genre, and averages what is rated in it", () => {
    expect(
      genreFigures([
        { genreIds: ["horror", "sci-fi"], rating: 80 },
        { genreIds: ["horror"], rating: null },
        { genreIds: ["horror"], rating: 61 },
        { genreIds: ["drama"], rating: null },
      ]).map(({ id, count, average }) => [id, count, average]),
    ).toEqual([
      ["horror", 3, 71],
      ["drama", 1, null],
      ["sci-fi", 1, 80],
    ]);
  });
});

describe("monthFigures", () => {
  it("has what was finished each month, and what was done of all added by its end", () => {
    const figures = monthFigures(
      [
        { createdAt: "2026-01-10T00:00:00Z", completedAt: null, times: times("2026-02-28") },
        { createdAt: "2026-02-10T00:00:00Z", completedAt: null, times: [] },
        // Added in March, watched in January and again in March.
        {
          createdAt: "2026-03-10T00:00:00Z",
          completedAt: null,
          times: times("2026-01-31", "2026-03-31"),
        },
      ],
      "2026-03-31",
      4,
    );
    expect(figures).toEqual([
      { month: "2025-12", finished: 0, added: 0, done: 0 },
      { month: "2026-01", finished: 1, added: 2, done: 1 },
      { month: "2026-02", finished: 1, added: 3, done: 2 },
      { month: "2026-03", finished: 1, added: 3, done: 2 },
    ]);
  });
});

describe("daysToFinish", () => {
  it("averages the times with both days known, by kind", () => {
    const entry = (startedOn: string | undefined, finishedOn: string, mediaType = "game") => ({
      mediaType,
      animationOrigin: null,
      completedAt: null,
      times: [{ done: true, startedOn, finishedOn }],
    });
    expect(
      daysToFinish([
        entry("2026-01-01", "2026-01-01"),
        entry("2026-01-01", "2026-01-10"),
        entry(undefined, "2026-01-10"),
        entry("2026-01-12", "2026-01-10"),
        entry("2025-12-31", "2026-01-02", "book"),
      ]),
    ).toEqual([
      { type: "game", average: 6, count: 2 },
      { type: "book", average: 3, count: 1 },
    ]);
  });
});

describe("episodesIn", () => {
  it("counts the episodes watched in a year, over every time through", () => {
    const entry: { times: Time[] } = {
      times: [
        { done: true, episodes: { "1": { "1": "2025-12-31", "2": "2026-01-01" } } },
        { done: false, episodes: { "1": { "1": "2026-02-01" } } },
      ],
    };
    expect(episodesIn([entry, { times: [] }], 2026)).toBe(2);
  });
});

describe("softened", () => {
  it("spreads a lone count over its neighbors and keeps the total", () => {
    expect(softened([0, 0, 4, 0, 0])).toEqual([0, 1, 2, 1, 0]);
  });

  it("keeps the total at the ends too", () => {
    const counts = [4, 0, 0, 8];
    expect(softened(counts)).toEqual([3, 1, 2, 6]);
    expect(softened(counts).reduce((a, b) => a + b)).toBe(12);
  });

  it("leaves a flat run flat", () => {
    expect(softened([3, 3, 3])).toEqual([3, 3, 3]);
  });
});
