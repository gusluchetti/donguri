import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { classify, isWork, type Refs } from "~/catalog/classify";
import entitiesJson from "~/catalog/fixtures/entities.json";
import refsJson from "~/catalog/fixtures/refs.json";
import { loadWorks } from "~/catalog/load";
import type { WikidataEntity } from "~/catalog/wikidata";
import { getDb } from "~/db";
import { works } from "~/db/schema";
import { type SearchFilter, searchWorkIds } from "./works.search";

const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
// Inception, Spirited Away, The Immigrant (1917 short), Friends: The Reunion, Wanted
const IDS = ["Q25188", "Q155653", "Q1070468", "Q106639064", "Q4444"];

const cleanup = () => getDb().delete(works).where(inArray(works.wikidataId, IDS));

/** Search, restricted to this test's works, returning QIDs in result order. */
async function search(query: string, filter: SearchFilter = {}): Promise<string[]> {
  const db = getDb();
  const ids = await searchWorkIds(db, query, filter);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: works.id, wikidataId: works.wikidataId })
    .from(works)
    .where(inArray(works.id, ids));
  const qid = new Map(rows.map((r) => [r.id, r.wikidataId]));
  return ids.map((id) => qid.get(id) as string).filter((q) => IDS.includes(q));
}

describe("title search", () => {
  beforeAll(async () => {
    await cleanup();
    await loadWorks(
      IDS.map((id) => {
        const result = classify(entities[id], refsJson as Refs);
        if (!result.ok || !isWork(result.item)) throw new Error(`${id} rejected`);
        return result.item;
      }),
    );
  });
  afterAll(cleanup);

  it("finds a title by exact match, any case or punctuation", async () => {
    expect(await search("Inception")).toContain("Q25188");
    expect(await search("  INCEPTION!! ")).toContain("Q25188");
    expect(await search("friends the reunion")).toContain("Q106639064");
  });

  it("finds a title from its first letters", async () => {
    expect(await search("ince")).toContain("Q25188");
    expect(await search("spiri")).toContain("Q155653");
    expect(await search("sp")).toContain("Q155653");
  });

  it("finds a title despite a typo", async () => {
    expect(await search("incepton")).toContain("Q25188");
    expect(await search("spirited awya")).toContain("Q155653");
  });

  it("finds a title from a word in the middle", async () => {
    expect(await search("immigrant")).toContain("Q1070468");
    expect(await search("reunion")).toContain("Q106639064");
  });

  it("finds a title in its original script and by an alias", async () => {
    expect(await search("千と千尋の神隠し")).toContain("Q155653");
    expect(await search("千と千尋")).toContain("Q155653");
    expect(await search("sen to chihiro")).toContain("Q155653");
  });

  it("puts an exact match ahead of longer titles with the same start", async () => {
    const results = await search("wanted");
    expect(results[0]).toBe("Q4444");
  });

  it("applies the anime filter", async () => {
    expect(await search("spirited", { anime: true })).toContain("Q155653");
    expect(await search("spirited", { anime: false })).not.toContain("Q155653");
    expect(await search("inception", { anime: true })).not.toContain("Q25188");
  });

  it("returns nothing for empty or punctuation-only input", async () => {
    expect(await searchWorkIds(getDb(), "")).toEqual([]);
    expect(await searchWorkIds(getDb(), " …!? ")).toEqual([]);
  });

  it("is not fooled by LIKE wildcards in the query", async () => {
    expect(await search("%")).toEqual([]);
  });
});
