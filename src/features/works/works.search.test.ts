import { describe, expect, it } from "vitest";
import { mergeMatches, searchTerms } from "./works.search";
import { initialisms, shortenedTitles, shorthandFor } from "./works.shorthand";

describe("shorthand", () => {
  it("takes the initials of a title, with and without a leading article", () => {
    expect(initialisms("Game of Thrones")).toEqual(["got"]);
    expect(initialisms("The Lord of the Rings")).toEqual(["tlotr", "lotr"]);
    expect(initialisms("Counter-Strike")).toEqual(["cs"]);
    expect(initialisms("How I Met Your Mother")).toEqual(["himym"]);
  });

  it("keeps numbers whole, in Roman and plain digits", () => {
    expect(initialisms("Final Fantasy VII")).toEqual(["ffvii", "ff7", "ff vii", "ff 7"]);
    expect(initialisms("Grand Theft Auto V")).toEqual(["gtav", "gta5", "gta v", "gta 5"]);
    expect(initialisms("Red Dead Redemption 2")).toEqual(["rdr2", "rdr 2"]);
    expect(initialisms("I Am Legend")).toEqual(["ial"]);
  });

  it("makes nothing from one word, long titles, other scripts or bare numbers", () => {
    expect(initialisms("Overwatch")).toEqual([]);
    expect(initialisms("The Lord of the Rings: The Fellowship of the Ring")).toEqual([]);
    expect(initialisms("千と千尋の神隠し")).toEqual([]);
    expect(initialisms("進撃 の 巨人")).toEqual([]);
    expect(initialisms("2 12")).toEqual([]);
  });

  it("shortens the name before a colon and keeps the rest typeable", () => {
    expect(shortenedTitles("Grand Theft Auto: San Andreas")).toEqual(["gta san andreas"]);
    expect(shortenedTitles("The Lord of the Rings: The Two Towers")).toEqual([
      "tlotr the two towers",
      "lotr the two towers",
    ]);
    expect(shortenedTitles("Inception")).toEqual([]);
    expect(shortenedTitles("Alien: Covenant")).toEqual([]);
  });

  it("gathers a work's own initials, each part's, its collections' and the hand list", () => {
    expect(
      shorthandFor({
        wikidataId: "Q17185964",
        title: "The Legend of Zelda: Breath of the Wild",
      }),
    ).toEqual(["tloz", "loz", "botw"]);
    expect(shorthandFor({ wikidataId: "Q1", title: "Counter-Strike: Global Offensive" })).toEqual([
      "csgo",
      "cs",
    ]);
    expect(
      shorthandFor({ wikidataId: "Q2", title: "Iron Man" }, [
        { wikidataId: "Q3", names: ["Marvel Cinematic Universe", "MCU", "Univers Marvel"] },
      ]),
    ).toEqual(["im", "marvel cinematic universe", "mcu"]);
    expect(shorthandFor({ wikidataId: "Q18515944", title: "Overwatch" })).toEqual(["ow"]);
    expect(
      shorthandFor({ wikidataId: "Q4", title: "Overwatch 2" }, [
        { wikidataId: "Q73398918", names: ["Overwatch"] },
      ]),
    ).toEqual(["o2", "ow", "overwatch"]);
  });
});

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

describe("searchTerms", () => {
  it("normalizes, drops empties and removes duplicates", () => {
    expect(
      searchTerms(["Amélie", "amelie", null, "…", "Le Fabuleux Destin d'Amélie Poulain"]),
    ).toEqual(["amelie", "le fabuleux destin d amelie poulain"]);
  });
});
