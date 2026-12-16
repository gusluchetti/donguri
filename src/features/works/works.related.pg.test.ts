import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Classified,
  type ClassifiedCollection,
  type ClassifiedWork,
  classify,
  isWork,
  type Refs,
} from "~/catalog/classify";
import entitiesJson from "~/catalog/fixtures/entities.json";
import refsJson from "~/catalog/fixtures/refs.json";
import { applyRedirects, loadWorks, newTally, removeWorks } from "~/catalog/load";
import type { WikidataEntity } from "~/catalog/wikidata";
import { getDb } from "~/db";
import { collectionMembers, collections, workRelations, works } from "~/db/schema";
import { getWorkWithIds, randomWorkId, SHUFFLE_LEAN, shuffleKey } from "./works.data";
import { getCollection, relatedTo } from "./works.related";

const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
// Made-up ids carrying real fixture data, so a catalog already in the database is left alone.
const id = (n: number) => `Q9900000005${String(n).padStart(2, "0")}`;
const [GAME, DLC, EXPANSION, SEQUEL, THIRD, SERIES, FRANCHISE, LIST, ABSENT, PARODY] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
].map(id);
const WORKS = [GAME, DLC, EXPANSION, SEQUEL, THIRD, PARODY];
const COLLECTIONS = [SERIES, FRANCHISE];

function game(wikidataId: string, over: Partial<ClassifiedWork>): ClassifiedWork {
  const result = classify(entities.Q163628, refsJson as Refs);
  if (!result.ok || !isWork(result.item)) throw new Error("fixture rejected");
  return { ...result.item, wikidataId, collections: [], relations: [], ...over };
}
const group = (wikidataId: string, type: ClassifiedCollection["type"]): ClassifiedCollection => ({
  kind: "collection",
  wikidataId,
  type,
  title: `Made-up ${type}`,
  description: null,
  aliases: ["MU"],
  sitelinks: 3,
  wikidataRevision: 1,
});

const catalog = (): Classified[] => [
  group(SERIES, "series"),
  group(FRANCHISE, "franchise"),
  game(GAME, {
    title: "First",
    releaseDate: "2001-01-01",
    collections: [
      { id: SERIES, ordinal: 1 },
      { id: FRANCHISE, ordinal: null },
      { id: LIST, ordinal: 7 },
    ],
    relations: [{ type: "based_on", to: ABSENT }],
  }),
  game(DLC, {
    title: "First: Extra Map",
    subkind: "dlc",
    releaseDate: "2002-01-01",
    collections: [{ id: SERIES, ordinal: null }],
    relations: [{ type: "expansion_of", to: GAME }],
  }),
  game(EXPANSION, {
    title: "First: Second Act",
    subkind: "expansion",
    releaseDate: "2003-01-01",
    relations: [{ type: "expansion_of", to: GAME }],
  }),
  // The sequel link is stated on the sequel only; the third game is linked from the second.
  game(SEQUEL, {
    title: "Second",
    releaseDate: "2005-01-01",
    collections: [
      { id: SERIES, ordinal: 2 },
      { id: FRANCHISE, ordinal: null },
    ],
    relations: [
      { type: "follows", to: GAME },
      { type: "followed_by", to: THIRD },
    ],
  }),
  game(THIRD, {
    title: "Third",
    releaseDate: "2009-01-01",
    collections: [{ id: SERIES, ordinal: null }],
  }),
  // In the series and based on the first game, as Wikidata files a parody.
  game(PARODY, {
    title: "This Is Not First XXX",
    isAdult: true,
    releaseDate: "2010-01-01",
    collections: [{ id: SERIES, ordinal: null }],
    relations: [{ type: "based_on", to: GAME }],
  }),
];

const related = async (wikidataId: string) => {
  const found = await getWorkWithIds(wikidataId);
  if (!found) throw new Error(`${wikidataId} is not in the catalog`);
  return relatedTo(found.work);
};
// What a page lists by default.
const titles = (list: { title: string; hidden?: boolean }[]) =>
  list.filter((work) => !work.hidden).map((work) => work.title);

const cleanup = async () => {
  const db = getDb();
  await db.delete(works).where(inArray(works.wikidataId, WORKS));
  await db.delete(collections).where(inArray(collections.wikidataId, COLLECTIONS));
  await db.delete(collectionMembers).where(inArray(collectionMembers.workWikidataId, WORKS));
  await db.delete(workRelations).where(inArray(workRelations.fromWikidataId, WORKS));
};

describe("related works", () => {
  beforeAll(async () => {
    await cleanup();
    await loadWorks(catalog());
  });
  afterAll(cleanup);

  it("lists a game's expansions and DLC, and points each back at the game", async () => {
    expect(titles((await related(GAME)).expansions)).toEqual([
      "First: Extra Map",
      "First: Second Act",
    ]);
    expect(titles((await related(DLC)).expansionOf)).toEqual(["First"]);
  });

  it("picks a title at random, and one that is in the catalog", async () => {
    const picked = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const id = await randomWorkId();
      if (!id) throw new Error("nothing picked from a catalog that has titles");
      picked.add(id);
    }
    const found = await getDb()
      .select({ id: works.wikidataId })
      .from(works)
      .where(inArray(works.wikidataId, [...picked]));
    expect(found.length).toBe(picked.size);
    // Six made-up titles at least: twelve picks do not all land on one.
    expect(picked.size).toBeGreaterThan(1);
  });

  it("leans toward the known title: of the best known and the least known, it picks the first four times in five", async () => {
    // 4,000 picks between a score of 1 and a score of 0, each its own draw.
    const [{ known }] = await getDb().execute<{ known: number }>(sql`
      select (count(*) filter (where picked = 1))::float8 / count(*) as known
      from (
        select (
          select score from (values (0::float8), (1::float8)) v (score)
          order by ${shuffleKey(sql`score`)}, draw limit 1
        ) as picked
        from generate_series(1, 4000) draw
      ) picks`);
    const expected = SHUFFLE_LEAN / (SHUFFLE_LEAN + 1);
    expect(known).toBeGreaterThan(expected - 0.05);
    expect(known).toBeLessThan(expected + 0.05);
  });

  it("reads a sequel link from either end", async () => {
    expect(titles((await related(GAME)).next)).toEqual(["Second"]);
    expect(titles((await related(SEQUEL)).previous)).toEqual(["First"]);
    expect(titles((await related(SEQUEL)).next)).toEqual(["Third"]);
    expect(titles((await related(THIRD)).previous)).toEqual(["Second"]);
  });

  it("orders a series by stated position, then date, and leaves add-ons out of it", async () => {
    const [series, ...rest] = (await related(GAME)).collections;
    expect(series).toMatchObject({ wikidataId: SERIES, type: "series", total: 3 });
    expect(titles(series.members)).toEqual(["First", "Second", "Third"]);
    // The franchise holds a subset of the series, and the "list" is not a collection we hold.
    expect(rest).toEqual([]);
  });

  it("shows nothing for a link to a title that is not in the catalog", async () => {
    expect((await related(GAME)).basedOn).toEqual([]);
  });

  it("marks an adult title as hidden beside what it is based on, not on its own page", async () => {
    const beside = await related(GAME);
    expect(beside.adaptations).toMatchObject([{ title: "This Is Not First XXX", hidden: true }]);
    expect(beside.next).toMatchObject([{ title: "Second", hidden: false }]);
    // The series counts what a page shows by default.
    expect(beside.collections[0]?.total).toBe(3);
    expect(beside.collections[0]?.members.filter((m) => m.hidden)).toHaveLength(1);
    expect((await getCollection(SERIES))?.members.filter((m) => m.hidden)).toHaveLength(1);

    const own = await related(PARODY);
    expect(own.basedOn).toMatchObject([{ title: "First", hidden: false }]);
    expect(own.collections[0]?.members.every((m) => !m.hidden)).toBe(true);
    expect(own.collections[0]?.total).toBe(4);
  });

  it("serves a collection's own page, add-ons included", async () => {
    const page = await getCollection(SERIES);
    expect(titles(page?.members ?? [])).toEqual(["First", "Second", "First: Extra Map", "Third"]);
    expect(await getCollection(LIST)).toBeNull();
  });

  it("rewrites a work's links when they change, and drops them with the work", async () => {
    await loadWorks([{ ...(catalog()[5] as ClassifiedWork), relations: [], collections: [] }]);
    expect((await related(GAME)).next).toEqual([]);
    expect(titles((await related(GAME)).collections[0]?.members ?? [])).toEqual(["First", "Third"]);

    await removeWorks([DLC], newTally());
    expect(titles((await related(GAME)).expansions)).toEqual(["First: Second Act"]);
    const left = await getDb()
      .select()
      .from(workRelations)
      .where(inArray(workRelations.fromWikidataId, [DLC]));
    expect(left).toEqual([]);
  });

  it("removes a collection that was merged away or deleted", async () => {
    await applyRedirects([{ from: FRANCHISE, to: SERIES }]);
    expect(await getCollection(FRANCHISE)).toBeNull();
    await removeWorks([SERIES], newTally());
    expect((await related(GAME)).collections).toEqual([]);
  });
});
