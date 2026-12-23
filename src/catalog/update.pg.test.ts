import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { catalogChanges, entries, importRuns, users, wikidataRedirects, works } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import type { FetchedBatch } from "./api";
import entitiesJson from "./fixtures/entities.json";
import { catalogStatus } from "./runs";
import { applyChanges, updateCursor } from "./update";
import type { WikidataEntity } from "./wikidata";

const fixtures = entitiesJson as unknown as Record<string, WikidataEntity>;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

// Four made-up items standing in for what a real update meets.
const EDITED = "Q990000000021";
const NEW = "Q990000000022";
const DELETED = "Q990000000023";
const MERGED = "Q990000000024";
const SURVIVOR = "Q990000000025";
const NO_LONGER_A_FILM = "Q990000000026";
const ALL = [EDITED, NEW, DELETED, MERGED, SURVIVOR, NO_LONGER_A_FILM];

const film = (id: string, title: string): WikidataEntity => {
  const entity = clone(fixtures.Q25188);
  entity.id = id;
  entity.labels = { en: { language: "en", value: title } };
  return entity;
};

/** Wikidata as it stands "now": what a fetch of each id returns. */
const wikidata: Record<string, WikidataEntity> = {
  [EDITED]: film(EDITED, "Edited Title"),
  [NEW]: film(NEW, "Brand New Film"),
  [SURVIVOR]: film(SURVIVOR, "Survivor"),
  [NO_LONGER_A_FILM]: {
    ...film(NO_LONGER_A_FILM, "Now a Person"),
    claims: {
      P31: [
        {
          rank: "normal",
          mainsnak: {
            snaktype: "value",
            datavalue: { type: "wikibase-entityid", value: { id: "Q5" } },
          },
        },
      ],
    },
  },
};
const redirectsNow: Record<string, string> = { [MERGED]: SURVIVOR };

const getEntities = async (ids: string[]): Promise<FetchedBatch> => {
  const batch: FetchedBatch = { entities: [], redirects: {}, missing: [] };
  for (const id of ids) {
    const target = redirectsNow[id];
    if (target) {
      batch.redirects[id] = target;
      batch.entities.push(clone(wikidata[target]));
    } else if (wikidata[id]) batch.entities.push(clone(wikidata[id]));
    else batch.missing.push(id);
  }
  return batch;
};
const lookup = async (): Promise<FetchedBatch> => ({ entities: [], redirects: {}, missing: [] });

let userId: string;

beforeAll(async () => {
  const db = getDb();
  await db.delete(works).where(inArray(works.wikidataId, ALL));
  await db.insert(works).values([
    { wikidataId: EDITED, kind: "movie", type: "movie", title: "Old Title" },
    { wikidataId: DELETED, kind: "movie", type: "movie", title: "Deleted Film" },
    { wikidataId: MERGED, kind: "movie", type: "movie", title: "Duplicate" },
    { wikidataId: NO_LONGER_A_FILM, kind: "movie", type: "movie", title: "Was a Film" },
  ]);
  userId = (
    await signInWithIdentity(db, {
      provider: "google",
      subject: `update-test-${crypto.randomUUID()}`,
      handle: "ann",
    })
  ).userId;
  await db.insert(entries).values([
    { userId, wikidataId: MERGED, status: "complete", rating: 90 },
    { userId, wikidataId: DELETED, status: "next" },
  ]);
});

afterAll(async () => {
  const db = getDb();
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(works).where(inArray(works.wikidataId, ALL));
  await db.delete(wikidataRedirects).where(eq(wikidataRedirects.fromId, MERGED));
  await db.delete(catalogChanges);
  await db.delete(importRuns).where(inArray(importRuns.stage, ["update", "dump"]));
});

describe("applyChanges", () => {
  it("handles an edit, a new film, a deletion, a merge and a changed type in one pass", async () => {
    const db = getDb();
    const applied = await applyChanges([EDITED, NEW, DELETED, MERGED, NO_LONGER_A_FILM], {
      getEntities,
      lookup,
    });
    expect(applied).toMatchObject({
      requested: 5,
      upserted: 3, // edited, new, and the merge's survivor
      missing: 1,
      rejected: 1,
      redirects: 1,
      removed: 3, // deleted, no longer a film, and the merged duplicate
    });

    const titles = Object.fromEntries(
      (await db.select().from(works).where(inArray(works.wikidataId, ALL))).map((w) => [
        w.wikidataId,
        w.title,
      ]),
    );
    expect(titles).toEqual({
      [EDITED]: "Edited Title",
      [NEW]: "Brand New Film",
      [SURVIVOR]: "Survivor",
    });

    // The library follows the merge, and an entry for a deleted title is kept, not destroyed:
    // the user tracked it, and it is theirs.
    const mine = await db.select().from(entries).where(eq(entries.userId, userId));
    expect(mine.map((e) => [e.wikidataId, e.rating]).sort()).toEqual(
      [
        [SURVIVOR, 90],
        [DELETED, null],
      ].sort(),
    );
  });

  it("writes nothing when run again with no further changes", async () => {
    const applied = await applyChanges([EDITED, NEW, MERGED], { getEntities, lookup });
    expect(applied).toMatchObject({ upserted: 0, unchanged: 3, removed: 0 });
  });
});

describe("the change log", () => {
  const logged = async () => {
    const rows = await getDb()
      .select()
      .from(catalogChanges)
      .where(inArray(catalogChanges.wikidataId, ALL))
      .orderBy(catalogChanges.id);
    return rows.map((row) => [row.wikidataId, row.field, row.before, row.after]);
  };

  it("has what the pass above changed", async () => {
    const rows = await logged();
    expect(rows).toContainEqual([EDITED, "title", "Old Title", "Edited Title"]);
    expect(rows).toContainEqual([NEW, "added", null, "Brand New Film"]);
    expect(rows).toContainEqual([DELETED, "removed", "Deleted Film", null]);
    expect(rows).toContainEqual([MERGED, "removed", "Duplicate", SURVIVOR]);
    expect(rows).toContainEqual([NO_LONGER_A_FILM, "removed", "Was a Film", null]);
  });

  it("gets each value that moved, and nothing from an edit that touches none we keep", async () => {
    await getDb().delete(catalogChanges);
    const entity = wikidata[NEW];
    entity.lastrevid = 999_999;
    entity.descriptions = { ...entity.descriptions, uz: { language: "uz", value: "film" } };
    expect(await applyChanges([NEW], { getEntities, lookup })).toMatchObject({
      upserted: 0,
      unchanged: 1,
      changes: 0,
    });

    entity.labels = { en: { language: "en", value: "Renamed Film" } };
    const time = { time: "+2030-05-01T00:00:00Z", precision: 10 };
    entity.claims = {
      ...entity.claims,
      P577: [
        {
          rank: "normal",
          mainsnak: { snaktype: "value", datavalue: { type: "time", value: time } },
        },
      ],
      P57: [
        {
          rank: "normal",
          mainsnak: {
            snaktype: "value",
            datavalue: { type: "wikibase-entityid", value: { id: "Q990000000099" } },
          },
        },
      ],
    };
    await applyChanges([NEW], { getEntities, lookup });
    const rows = Object.fromEntries(
      (await logged()).map(([, field, was, is]) => [field, [was, is]]),
    );
    expect(rows).toMatchObject({
      title: ["Brand New Film", "Renamed Film"],
      release_date: [expect.any(String), "2030-05"],
      director: [expect.any(Array), ["Q990000000099"]],
    });
    expect(Object.keys(rows).sort()).toEqual(["director", "names", "release_date", "title"]);
  });
});

describe("updateCursor", () => {
  const run = (stage: string, startedAt: string, counts: Record<string, unknown>, ok = true) =>
    getDb()
      .insert(importRuns)
      .values({ stage, startedAt: new Date(startedAt), durationMs: 1, ok, counts });

  it("continues from the dump's date, then from the last successful update", async () => {
    await getDb()
      .delete(importRuns)
      .where(inArray(importRuns.stage, ["update", "dump"]));
    expect(await updateCursor()).toBeNull();

    await run("dump", "2026-12-10T00:00:00Z", { dumpModified: "2026-12-08T03:09:01.000Z" });
    expect((await updateCursor())?.toISOString()).toBe("2026-12-08T03:09:01.000Z");

    await run("update", "2026-12-11T01:15:00Z", { until: "2026-12-11T01:14:30.000Z" });
    await run("update", "2026-12-11T09:15:00Z", { until: "2026-12-11T09:14:40.000Z" });
    // A failed run and a --limit run (no "until") do not move the cursor.
    await run("update", "2026-12-11T17:15:00Z", {}, false);
    await run("update", "2026-12-11T18:00:00Z", { since: "x" });
    expect((await updateCursor())?.toISOString()).toBe("2026-12-11T09:14:40.000Z");
  });

  it("reports the catalog as stale once updates stop arriving", async () => {
    const soon = await catalogStatus(new Date("2026-12-12T02:00:00Z"));
    expect(soon).toMatchObject({
      lastUpdate: "2026-12-11T18:00:00.000Z",
      lastReconcile: null,
      lastFailure: null,
      stale: false,
    });
    expect((await catalogStatus(new Date("2026-12-12T15:00:00Z"))).stale).toBe(true);

    await run("update", "2026-12-12T01:15:00Z", {}, false);
    const failed = await catalogStatus(new Date("2026-12-12T02:00:00Z"));
    expect(failed.lastFailure).toMatchObject({ stage: "update", at: "2026-12-12T01:15:00.000Z" });
    expect(failed.lastUpdate).toBe("2026-12-11T18:00:00.000Z");
  });

  it("takes the number of works from the last run that counted them, not from the table", async () => {
    const counted = sql`${importRuns.counts} ? 'worksInDatabase'`;
    await getDb().delete(importRuns).where(counted);
    const [{ inTable }] = await getDb().select({ inTable: sql<number>`count(*)::int` }).from(works);
    // No run has counted yet: the table is counted.
    expect((await catalogStatus()).works).toBe(inTable);

    await run("load", "2026-12-12T03:00:00Z", { worksInDatabase: 1_161_531 });
    await run("update", "2026-12-12T04:00:00Z", { worksInDatabase: 99 }, false);
    await run("popularity", "2026-12-12T05:00:00Z", { scored: 5 });
    expect((await catalogStatus()).works).toBe(1_161_531);

    await run("update", "2026-12-12T09:15:00Z", { worksInDatabase: 1_161_600 });
    expect((await catalogStatus()).works).toBe(1_161_600);
    await getDb().delete(importRuns).where(counted);
  });

  it("is not stale before the first update has ever run", async () => {
    await getDb()
      .delete(importRuns)
      .where(inArray(importRuns.stage, ["update", "dump"]));
    expect(await catalogStatus()).toMatchObject({ lastUpdate: null, stale: false });
  });
});
