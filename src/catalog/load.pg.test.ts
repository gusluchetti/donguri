import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { workExternalIds, works, workTitles } from "~/db/schema";
import { type ClassifiedWork, classify, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { loadWorks } from "./load";
import type { WikidataEntity } from "./wikidata";

const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
const IDS = ["Q25188", "Q155653"];

function fixture(id: string): ClassifiedWork {
  const result = classify(entities[id], refsJson as Refs);
  if (!result.ok) throw new Error(`${id} rejected`);
  return result.work;
}

const cleanup = () => getDb().delete(works).where(inArray(works.wikidataId, IDS));

describe("load stage", () => {
  beforeAll(cleanup);
  afterAll(cleanup);

  it("inserts works with their titles and external ids", async () => {
    const counts = await loadWorks(IDS.map(fixture));
    expect(counts.upserted).toBe(2);

    const db = getDb();
    const [row] = await db.select().from(works).where(eq(works.wikidataId, "Q155653"));
    expect(row).toMatchObject({
      kind: "movie",
      isAnime: true,
      title: "Spirited Away",
      releaseDate: "2001-07-20",
      releasePrecision: "day",
      countries: ["JP"],
    });
    const ids = await db.select().from(workExternalIds).where(eq(workExternalIds.workId, row.id));
    expect(ids.map((i) => i.source).sort()).toEqual(
      ["anidb", "anilist", "ann", "imdb", "mal", "tmdb_movie"].sort(),
    );
    const titles = await db.select().from(workTitles).where(eq(workTitles.workId, row.id));
    expect(titles.length).toBe(fixture("Q155653").titles.length);
  });

  it("re-loading keeps the row and clears what Wikidata dropped", async () => {
    const db = getDb();
    const [before] = await db.select().from(works).where(eq(works.wikidataId, "Q25188"));

    const changed = { ...fixture("Q25188"), runtimeMinutes: null, externalIds: [], countries: [] };
    await loadWorks([changed]);

    const [after] = await db.select().from(works).where(eq(works.wikidataId, "Q25188"));
    expect(after.id).toBe(before.id);
    expect(after.runtimeMinutes).toBeNull();
    expect(after.countries).toEqual([]);
    const ids = await db.select().from(workExternalIds).where(eq(workExternalIds.workId, after.id));
    expect(ids).toEqual([]);
  });

  it("removes a work that is now rejected, along with its child rows", async () => {
    const db = getDb();
    const [row] = await db.select().from(works).where(eq(works.wikidataId, "Q155653"));
    const counts = await loadWorks([], ["Q155653"]);
    expect(counts.removed).toBe(1);
    expect(await db.select().from(workTitles).where(eq(workTitles.workId, row.id))).toEqual([]);
  });
});
