import { describe, expect, it } from "vitest";
import { mergeMatches } from "./works.search";

describe("mergeMatches", () => {
  // Ranks as search stores them: a billion steps from the least known to the best known.
  const place = (percent: number) => Math.round(percent * 10_000_000);

  it("puts a clearly better-known title that holds the word above a little-known exact one", () => {
    const prefix = [
      { work_id: "rings-2017", rank: place(98.7), tier: 0 },
      { work_id: "rings-album", rank: place(36), tier: 0 },
      { work_id: "rings-of-power", rank: place(99.95), tier: 1 },
    ];
    const fuzzy = [
      { work_id: "lord-of-the-rings", rank: place(100), similarity: 1 },
      { work_id: "rings-of-power", rank: place(99.95), similarity: 1 },
      { work_id: "the-ring", rank: place(99), similarity: 0.8 },
      { work_id: "kings", rank: place(100), similarity: 0.6 },
    ];
    expect(mergeMatches(prefix, fuzzy)).toEqual([
      "lord-of-the-rings",
      "rings-of-power",
      "rings-2017",
      "rings-album",
      "the-ring",
      "kings",
    ]);
  });

  it("keeps an exact title first when the others are only a little better known", () => {
    const prefix = [
      { work_id: "it", rank: place(99.9), tier: 0 },
      { work_id: "its-a-wonderful-life", rank: place(99.95), tier: 1 },
    ];
    const words = [{ work_id: "news-of-the-world", rank: place(100), similarity: 1 }];
    expect(mergeMatches(prefix, words)).toEqual([
      "it",
      "news-of-the-world",
      "its-a-wonderful-life",
    ]);
  });

  it("accepts numeric columns that arrive as strings", () => {
    const fuzzy = [{ work_id: "a", rank: 1, similarity: "1" as unknown as number }];
    expect(
      mergeMatches([{ work_id: "b", rank: 5, tier: "1" as unknown as number }], fuzzy),
    ).toEqual(["b", "a"]);
  });
});
