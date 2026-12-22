import { describe, expect, it } from "vitest";
import { dayIn, heatOf, streakOf, yearGrid } from "./activity";

describe("streakOf", () => {
  it("counts the days in a row up to today", () => {
    expect(streakOf(["2026-02-27", "2026-02-28", "2026-03-01"], "2026-03-01")).toEqual({
      now: 3,
      longest: 3,
      today: true,
    });
  });
  it("still stands on the day after, and is gone the day after that", () => {
    const days = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-03-01"];
    expect(streakOf(days, "2026-03-02")).toEqual({ now: 1, longest: 3, today: false });
    expect(streakOf(days, "2026-03-03")).toEqual({ now: 0, longest: 3, today: false });
  });
  it("is nothing without a day", () => {
    expect(streakOf([], "2026-03-01")).toEqual({ now: 0, longest: 0, today: false });
  });
});

describe("dayIn", () => {
  const evening = new Date("2026-03-02T01:30:00Z");
  it("is the day where the reader is", () => {
    expect(dayIn("America/Sao_Paulo", evening)).toBe("2026-03-01");
    expect(dayIn("Asia/Tokyo", evening)).toBe("2026-03-02");
  });
  it("is the day in UTC for no zone, or one that is not a zone", () => {
    expect(dayIn(undefined, evening)).toBe("2026-03-02");
    expect(dayIn("Nowhere/At all", evening)).toBe("2026-03-02");
  });
});

describe("yearGrid", () => {
  it("has 53 weeks from a Sunday, the last one up to today", () => {
    // A Wednesday.
    const grid = yearGrid([["2026-03-03", 4]], "2026-03-04");
    expect(grid).toHaveLength(53);
    expect(grid.slice(0, 52).every((week) => week.length === 7)).toBe(true);
    expect(grid[52]).toEqual([
      ["2026-03-01", 0],
      ["2026-03-02", 0],
      ["2026-03-03", 4],
      ["2026-03-04", 0],
    ]);
    expect(grid[0][0][0]).toBe("2025-03-02");
  });
});

describe("heatOf", () => {
  it("has a step for nothing and four above", () => {
    expect([0, 1, 2, 3, 5, 6, 10, 11, 500].map(heatOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});
