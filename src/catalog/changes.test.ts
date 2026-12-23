import { describe, expect, it } from "vitest";
import {
  type Change,
  describeChange,
  describeChanges,
  diffItems,
  diffValues,
  type Item,
  mergeChanges,
  newNames,
} from "./changes";

const change = (field: string, before: Change["before"], after: Change["after"], part = "") => ({
  wikidataId: "Q1",
  part: part || null,
  field,
  before,
  after,
});

describe("diffValues", () => {
  it("tells what moved, and for a list only what left and what joined", () => {
    expect(
      diffValues(
        { title: "Dune", runtime: null, cast: ["Q1", "Q2"], genres: ["scifi"], imdb: ["tt1"] },
        { title: "Dune", runtime: 155, cast: ["Q2", "Q3"], genres: ["scifi"] },
      ),
    ).toEqual([
      { field: "runtime", before: null, after: 155 },
      { field: "cast", before: ["Q1"], after: ["Q3"] },
      { field: "imdb", before: ["tt1"], after: [] },
    ]);
  });
});

describe("diffItems", () => {
  const item = (over: Partial<Item> = {}): Item => ({
    wikidataId: "Q1",
    part: null,
    name: "Dune",
    values: { title: "Dune" },
    ...over,
  });
  it("tells one that arrived, went or was merged in one change", () => {
    const none = new Map<string, Item>();
    const one = new Map([["Q1", item()]]);
    expect(diffItems(none, one)).toEqual([change("added", null, "Dune")]);
    expect(diffItems(one, none)).toEqual([change("removed", "Dune", null)]);
    expect(diffItems(one, none, { Q1: "Q2" })).toEqual([change("removed", "Dune", "Q2")]);
    expect(diffItems(one, one)).toEqual([]);
  });

  it("files a season's changes under its series", () => {
    const season = (episodes: number) =>
      new Map([["Q9", item({ part: "season 3", values: { episodes } })]]);
    expect(diffItems(season(8), season(10))).toEqual([change("episodes", 8, 10, "season 3")]);
  });
});

describe("mergeChanges", () => {
  it("goes from the first value to the last, and drops what was undone", () => {
    expect(
      mergeChanges([
        change("title", "A", "B"),
        change("runtime", 90, 95),
        change("cast", ["Q1"], ["Q2"]),
        change("title", "B", "C"),
        change("runtime", 95, 90),
        change("cast", ["Q2"], ["Q3"]),
        change("tags", [], ["noir"]),
        change("tags", ["noir"], []),
      ]),
    ).toEqual([change("title", "A", "C"), change("cast", ["Q1"], ["Q3"])]);
  });
});

describe("newNames", () => {
  it("leaves out a name that only moved to another language", () => {
    const names = (before: string[], after: string[]) => newNames([change("names", before, after)]);
    expect(names(["en: Red"], ["mul: Red"])).toEqual([]);
    expect(names(["en: DOOM", "es: X: Y"], ["mul: DOOM", "en: DOOM II"])).toEqual([
      change("names", ["X: Y"], ["DOOM II"]),
    ]);
    expect(newNames([change("runtime", 1, 2)])).toHaveLength(1);
  });
});

describe("describeChanges", () => {
  it("writes a change on one line", () => {
    expect(describeChange(change("release_date", "2013", "2014-11-05"))).toBe(
      "Release date: 2013 → 2014-11-05",
    );
    expect(describeChange(change("runtime", null, 155))).toBe("Runtime: + 155");
    expect(describeChange(change("cast", ["Ann"], ["Bo", "Cy"]))).toBe("Cast: + Bo, Cy − Ann");
    expect(describeChange(change("cast", ["Ann"], []))).toBe("Cast: − Ann");
    expect(describeChange(change("episodes", 8, 10, "season 3"))).toBe("Season 3 episodes: 8 → 10");
    expect(describeChange(change("removed", "Dune", "Dune: Part One"))).toBe(
      "Title removed: Dune, now part of Dune: Part One",
    );
    expect(describeChange(change("description", null, "x".repeat(200)))).toHaveLength(95);
  });

  it("keeps a title short: new episodes in one line, the rest up to the limit", () => {
    const changes = [
      ...[1, 2, 3].map((n) => change("added", null, `Episode ${n}`, `S3E${n}`)),
      change("title", "A", "B"),
      change("runtime", 1, 2),
    ];
    expect(describeChanges(changes)).toEqual(["Title: A → B", "Runtime: 1 → 2", "Episodes: + 3"]);
    expect(describeChanges(changes, 1)).toEqual(["Title: A → B", "and 2 more"]);
    expect(describeChanges([change("title", "A", "B"), change("added", null, "B")])).toEqual([
      "New",
    ]);
  });
});
