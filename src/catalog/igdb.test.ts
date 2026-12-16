import { afterEach, describe, expect, it, vi } from "vitest";
import { asCounts, gamesQuery, igdbStage, isSlug, valuesQuery } from "./igdb";

afterEach(() => vi.unstubAllEnvs());

describe("igdb", () => {
  it("turns IGDB's shares back into counts: the smallest share anyone has is one", () => {
    const counts = asCounts(
      new Map([
        [121, 0.006],
        [17_000, 0.000_002],
        [1020, 0.000_005],
        [7, 0],
      ]),
    );
    expect(counts.get(17_000)).toBe(1);
    expect(counts.get(1020)).toBe(3);
    expect(counts.get(121)).toBe(3000);
    // No share is no row, not a zero that would count as "IGDB has a number for it".
    expect(counts.has(7)).toBe(false);
    expect(asCounts(new Map()).size).toBe(0);
  });

  it("asks only for values that can sit between quotes", () => {
    expect(isSlug("grand-theft-auto-v")).toBe(true);
    expect(isSlug("wall$treet")).toBe(true);
    expect(isSlug("https://www.igdb.com/games/gacha-club")).toBe(false);
    expect(isSlug("Game Store Chronicle")).toBe(false);
    expect(isSlug('a"; fields *;')).toBe(false);
  });

  it("writes the queries IGDB reads", () => {
    expect(gamesQuery(["minecraft", "stardew-valley"])).toBe(
      'fields slug; where slug = ("minecraft","stardew-valley"); limit 500;',
    );
    expect(valuesQuery(4, [121, 17_000])).toBe(
      "fields game_id,value; where popularity_type = 4 & game_id = (121,17000); limit 500;",
    );
  });

  it("does nothing without a key", async () => {
    vi.stubEnv("IGDB_CLIENT_ID", "");
    vi.stubEnv("IGDB_CLIENT_SECRET", "");
    const said: string[] = [];
    const counts = await igdbStage({ log: (line) => said.push(line) });
    expect(counts).toEqual({ skipped: "no IGDB key" });
    expect(said.join(" ")).toContain("IGDB_CLIENT_ID");
  });
});
