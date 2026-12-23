import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import {
  entries,
  users,
  wikidataRedirects,
  workExternalIds,
  workPopularity,
  works,
  workTitles,
} from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { listWorkRows } from "~/features/works/works.data";
import { type ClassifiedWork, classify, isWork, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { applyRedirects, loadWorks } from "./load";
import type { WikidataEntity } from "./wikidata";

const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
const IDS = ["Q25188", "Q155653"];

function fixture(id: string): ClassifiedWork {
  const result = classify(entities[id], refsJson as Refs);
  if (!result.ok || !isWork(result.item)) throw new Error(`${id} rejected`);
  return result.item;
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
      type: "anime",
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

  it("keeps a work's type beside its score, where one type's lists read it", async () => {
    const db = getDb();
    const id = "Q999000003";
    const film = { ...fixture("Q25188"), wikidataId: id };
    try {
      await loadWorks([film]);
      await loadWorks([{ ...film, kind: "tv" as const, type: "anime" }]);
      const [row] = await db
        .select({ type: workPopularity.type })
        .from(workPopularity)
        .innerJoin(works, eq(works.id, workPopularity.workId))
        .where(eq(works.wikidataId, id));
      expect(row).toEqual({ type: "anime" });
      const listed = await listWorkRows({ type: "anime" }, { limit: 1000 });
      expect(listed.items.map((work) => work.wikidataId)).toContain(id);
      expect(listed.items.every((work) => work.type === "anime")).toBe(true);
    } finally {
      await db.delete(works).where(eq(works.wikidataId, id));
    }
  });

  it("skips works whose content did not change", async () => {
    const db = getDb();
    const [before] = await db.select().from(works).where(eq(works.wikidataId, "Q155653"));
    const counts = await loadWorks(IDS.map(fixture).filter((w) => w.wikidataId === "Q155653"));
    expect(counts).toMatchObject({ upserted: 0, unchanged: 1 });
    const [after] = await db.select().from(works).where(eq(works.wikidataId, "Q155653"));
    expect(after.updatedAt).toEqual(before.updatedAt);

    const retitled = { ...fixture("Q155653"), description: "changed" };
    expect(await loadWorks([retitled])).toMatchObject({ upserted: 1, unchanged: 0 });
    await loadWorks([fixture("Q155653")]);
  });

  it("stores how exact the end date is, age ratings and the logo", async () => {
    await loadWorks([
      {
        ...fixture("Q25188"),
        endDate: "2013-01-01",
        endPrecision: "year",
        ageRatings: ["esrb:t"],
        logo: "Logo.svg",
      },
    ]);
    const [row] = await getDb().select().from(works).where(eq(works.wikidataId, "Q25188"));
    expect(row).toMatchObject({ endPrecision: "year", ageRatings: ["esrb:t"], logo: "Logo.svg" });
  });

  it("refuses a date whose precision is missing or disagrees with it", async () => {
    const db = getDb();
    const set = (values: Partial<typeof works.$inferInsert>) =>
      db.update(works).set(values).where(eq(works.wikidataId, "Q25188"));
    await expect(set({ endDate: "2013-01-01", endPrecision: null })).rejects.toThrow();
    await expect(set({ endDate: null, endPrecision: "year" })).rejects.toThrow();
    await expect(set({ endDate: "2013-03-05", endPrecision: "year" })).rejects.toThrow();
    await expect(set({ endDate: "2013-03-05", endPrecision: "month" })).rejects.toThrow();
    await expect(set({ releaseDate: "2010-07-08", releasePrecision: null })).rejects.toThrow();
    await set({ endDate: "2013-03-01", endPrecision: "month" });
    await set({ endDate: "2013-03-05", endPrecision: "day" });
  });

  it("removes a work that is now rejected, along with its child rows", async () => {
    const db = getDb();
    const [row] = await db.select().from(works).where(eq(works.wikidataId, "Q155653"));
    const counts = await loadWorks([], ["Q155653"]);
    expect(counts.removed).toBe(1);
    expect(await db.select().from(workTitles).where(eq(workTitles.workId, row.id))).toEqual([]);
  });
});

describe("merges", () => {
  // Made-up QIDs far outside the real range.
  const OLD = "Q990000000011";
  const NEW = "Q990000000012";
  const OTHER_OLD = "Q990000000013";
  let ann: string;
  let bob: string;

  beforeAll(async () => {
    const db = getDb();
    const make = async (name: string) =>
      (
        await signInWithIdentity(db, {
          provider: "google",
          subject: `merge-test-${name}-${crypto.randomUUID()}`,
          handle: name,
        })
      ).userId;
    ann = await make("ann");
    bob = await make("bob");
    await db.delete(works).where(inArray(works.wikidataId, [OLD, NEW]));
    await db.insert(works).values([
      { wikidataId: OLD, kind: "movie", type: "movie", title: "Duplicate" },
      { wikidataId: NEW, kind: "movie", type: "movie", title: "Survivor" },
    ]);
    await db.insert(entries).values([
      { userId: ann, wikidataId: OLD, status: "complete", rating: 80 },
      // Bob tracked both; the entry under the surviving id is the one kept.
      { userId: bob, wikidataId: OLD, status: "next" },
      { userId: bob, wikidataId: NEW, status: "complete", rating: 60 },
      { userId: bob, wikidataId: OTHER_OLD, status: "next" },
    ]);
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(users).where(inArray(users.id, [ann, bob]));
    await db.delete(works).where(inArray(works.wikidataId, [OLD, NEW]));
    await db.delete(wikidataRedirects).where(inArray(wikidataRedirects.fromId, [OLD]));
  });

  it("moves library entries to the surviving id and removes the merged work", async () => {
    const db = getDb();
    const tally = await applyRedirects([{ from: OLD, to: NEW }]);
    expect(tally).toMatchObject({ redirects: 1, removed: 1 });

    expect(await db.select().from(works).where(eq(works.wikidataId, OLD))).toEqual([]);
    const [redirect] = await db
      .select()
      .from(wikidataRedirects)
      .where(eq(wikidataRedirects.fromId, OLD));
    expect(redirect.toId).toBe(NEW);

    const annEntries = await db.select().from(entries).where(eq(entries.userId, ann));
    expect(annEntries).toMatchObject([{ wikidataId: NEW, status: "complete", rating: 80 }]);
    const bobEntries = await db.select().from(entries).where(eq(entries.userId, bob));
    expect(bobEntries.map((e) => [e.wikidataId, e.rating]).sort()).toEqual(
      [
        [NEW, 60],
        [OTHER_OLD, null],
      ].sort(),
    );
  });

  it("is safe to apply twice", async () => {
    expect(await applyRedirects([{ from: OLD, to: NEW }])).toMatchObject({ removed: 0 });
  });
});
