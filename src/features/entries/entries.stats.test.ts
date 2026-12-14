import { describe, expect, it } from "vitest";
import { averageRating, doneIn, kindCounts, ratingCounts, softened } from "./entries.stats";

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

describe("doneIn", () => {
  it("keeps what became done in that year", () => {
    const entries = [
      { status: "done", completedAt: "2026-03-01T10:00:00Z" },
      { status: "done", completedAt: "2025-12-31T23:00:00Z" },
      { status: "started", completedAt: null },
      { status: "done", completedAt: null },
    ];
    expect(doneIn(entries, 2026)).toEqual([entries[0]]);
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
