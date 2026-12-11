import { describe, expect, it } from "vitest";
import { mergeMatches, searchTerms } from "./works.search";

describe("mergeMatches", () => {
  it("orders exact, then prefix and whole-word matches by rank, then near misses", () => {
    const prefix = [
      { work_id: "rings-2017", rank: 40, tier: 0 },
      { work_id: "rings-of-power", rank: 60, tier: 1 },
    ];
    const fuzzy = [
      { work_id: "lord-of-the-rings", rank: 150, similarity: 1 },
      { work_id: "rings-of-power", rank: 60, similarity: 1 },
      { work_id: "the-ring", rank: 90, similarity: 0.8 },
      { work_id: "kings", rank: 200, similarity: 0.6 },
    ];
    expect(mergeMatches(prefix, fuzzy)).toEqual([
      "rings-2017",
      "lord-of-the-rings",
      "rings-of-power",
      "the-ring",
      "kings",
    ]);
  });

  it("accepts numeric columns that arrive as strings", () => {
    const fuzzy = [{ work_id: "a", rank: 1, similarity: "1" as unknown as number }];
    expect(
      mergeMatches([{ work_id: "b", rank: 5, tier: "1" as unknown as number }], fuzzy),
    ).toEqual(["b", "a"]);
  });
});

describe("searchTerms", () => {
  it("normalises, drops empties and removes duplicates", () => {
    expect(
      searchTerms(["Amélie", "amelie", null, "…", "Le Fabuleux Destin d'Amélie Poulain"]),
    ).toEqual(["amelie", "le fabuleux destin d amelie poulain"]);
  });
});
