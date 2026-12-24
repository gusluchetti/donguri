import { describe, expect, it } from "vitest";
import {
  episodeRows,
  itemsOfTypes,
  itemsToRefresh,
  MAX_REMOVAL_SHARE,
  planReconcile,
  readHalving,
} from "./update";

const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `Q${from + i}`);

describe("planReconcile", () => {
  it("returns the stored works that are in no type list", () => {
    const stored = ids(1000);
    const listed = new Set([...ids(995), "Q5000"]);
    expect(planReconcile(stored, listed)).toEqual(["Q996", "Q997", "Q998", "Q999", "Q1000"]);
  });

  it("finds nothing to do when every stored work is still listed", () => {
    expect(planReconcile(ids(100), new Set(ids(300)))).toEqual([]);
  });

  it("refuses an answer far smaller than the catalog", () => {
    expect(() => planReconcile(ids(1000), new Set(ids(100)))).toThrow(/incomplete answer/);
    expect(() => planReconcile(ids(1000), new Set(ids(100)), { force: true })).toThrow(
      /incomplete answer/,
    );
  });

  it("refuses to remove an unusual share of the catalog unless forced", () => {
    const stored = ids(1000);
    const tooMany = 1000 * MAX_REMOVAL_SHARE + 1;
    const listed = new Set(stored.slice(tooMany));
    expect(() => planReconcile(stored, listed)).toThrow(/--force/);
    expect(planReconcile(stored, listed, { force: true }).length).toBe(tooMany);
  });

  it("has nothing to check in an empty catalog", () => {
    expect(planReconcile([], new Set())).toEqual([]);
  });
});

describe("itemsOfTypes", () => {
  it("lists each item of the types once, and refuses a type the rules do not take", async () => {
    const list = async (query: string) => (query.includes("Q113671041") ? ["Q1", "Q2"] : ["Q2"]);
    expect(await itemsOfTypes(["Q113671041", "Q226730"], list)).toEqual(["Q1", "Q2"]);
    await expect(itemsOfTypes(["Q42"], list)).rejects.toThrow(/Q42/);
  });

  it("reads again by form too, and refuses what the rules read as neither", async () => {
    const list = async (query: string) => (query.includes("P7937") ? ["Q1", "Q2"] : ["Q2", "Q3"]);
    expect(await itemsToRefresh(["Q209939"], list)).toEqual(["Q2", "Q3", "Q1"]); // a type and a form
    expect(await itemsToRefresh(["Q21202185"], list)).toEqual(["Q2", "Q3"]); // a type
    await expect(itemsToRefresh(["Q42"], list)).rejects.toThrow(/Q42/);
  });
});

describe("episodeRows", () => {
  const wd = (id: string) => `http://www.wikidata.org/entity/${id}`;
  const row = (over: Record<string, string>) => ({ episode: wd("Q1"), season: wd("Q9"), ...over });

  it("folds an episode's repeated rows into one: English name, earliest date", () => {
    expect(
      episodeRows([
        row({ number: "4", title: "Cancer Man", lang: "mul", date: "2010-10-16T00:00:00Z" }),
        row({ number: "4", title: "Cancer Man (en)", lang: "en", date: "2008-02-17T00:00:00Z" }),
        row({ number: "4", title: "Ignored", lang: "mul", date: "2012-01-05T00:00:00Z" }),
      ]),
    ).toEqual([
      {
        wikidataId: "Q1",
        seasonWikidataId: "Q9",
        number: 4,
        title: "Cancer Man (en)",
        airDate: "2008-02-17",
      },
    ]);
  });

  it("keeps a date only as far as it is known, and prefers the finer of two that agree", () => {
    const aired = (...dates: [string, string][]) =>
      episodeRows(dates.map(([date, precision]) => row({ date, precision })))[0].airDate;
    expect(aired(["1969-01-01T00:00:00Z", "9"])).toBe("1969");
    expect(aired(["1969-11-01T00:00:00Z", "10"])).toBe("1969-11");
    expect(aired(["1969-01-01T00:00:00Z", "9"], ["1969-11-10T00:00:00Z", "11"])).toBe("1969-11-10");
    expect(aired(["1970-01-01T00:00:00Z", "9"], ["1969-11-10T00:00:00Z", "11"])).toBe("1969-11-10");
    expect(aired(["1900-01-01T00:00:00Z", "7"])).toBeNull();
  });

  it("keeps an episode with no name, number or date, and drops numbers that are not plain", () => {
    expect(
      episodeRows([
        row({}),
        row({ episode: wd("Q2"), number: "5-6" }),
        row({ episode: wd("Q3"), number: "12a", date: "-0044-03-15T00:00:00Z" }),
        row({ episode: "not an item" }),
      ]),
    ).toEqual(
      ["Q1", "Q2", "Q3"].map((wikidataId) => ({
        wikidataId,
        seasonWikidataId: "Q9",
        number: null,
        title: null,
        airDate: null,
      })),
    );
  });
});

describe("readHalving", () => {
  it("reads around the one item that makes a batch fail", async () => {
    const calls: number[] = [];
    const read = async (items: number[]) => {
      calls.push(items.length);
      if (items.length > 1 && items.includes(5)) throw new Error("cut short");
      return items.map((n) => n * 10);
    };
    expect(await readHalving([1, 2, 3, 4, 5, 6, 7, 8], read)).toEqual([
      10, 20, 30, 40, 50, 60, 70, 80,
    ]);
    expect(calls).toEqual([8, 4, 4, 2, 1, 1, 2]);
  });

  it("gives up on an item that fails alone", async () => {
    const read = async (): Promise<number[]> => {
      throw new Error("cut short");
    };
    await expect(readHalving([1, 2], read)).rejects.toThrow("cut short");
  });
});
