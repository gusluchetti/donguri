import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Classified, ClassifiedWork } from "~/catalog/classify";
import { classify, isWork, type Refs } from "~/catalog/classify";
import entitiesJson from "~/catalog/fixtures/entities.json";
import refsJson from "~/catalog/fixtures/refs.json";
import { loadWorks } from "~/catalog/load";
import type { WikidataEntity } from "~/catalog/wikidata";
import { getDb } from "~/db";
import {
  collections,
  entities as namedEntities,
  users,
  workEntities,
  workSearch,
  workSearchWords,
  works,
} from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
import { listWorkRows, searchWorkRows, type WorkFilter } from "./works.data";
import { addNameWords, refreshSearchWords, type SearchFilter, searchWorkIds } from "./works.search";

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

  it("narrows a list and a search by genre, year and the reader's own titles", async () => {
    const db = getDb();
    const { userId } = await signInWithIdentity(db, {
      provider: "google",
      subject: `filters-test-${crypto.randomUUID()}`,
      handle: "fil",
    });
    await saveEntry(db, userId, { wikidataId: "Q25188", status: "complete", rating: 80 });
    const listed = async (filter: WorkFilter) =>
      (await listWorkRows(filter, { limit: 100 })).items
        .map((work) => work.wikidataId)
        .filter((id) => IDS.includes(id));
    const found = async (query: string, filter: WorkFilter) =>
      (await searchWorkRows(query, filter, { limit: 20 })).items.map((work) => work.wikidataId);
    // The year beside the score is written with the scores, which this test does not run.
    await db.execute(sql`update work_popularity p set year = extract(year from w.release_date)
      from works w where w.id = p.work_id and w.wikidata_id = 'Q25188'`);

    const genres = ["sci-fi", "thriller"];
    await db
      .update(works)
      .set({ genres: ["sci-fi", "action", "thriller"] })
      .where(eq(works.wikidataId, "Q25188"));
    for (const narrow of [listed, (filter: WorkFilter) => found("inception", filter)]) {
      expect(await narrow({ genres })).toContain("Q25188");
      expect(await narrow({ genres: [...genres, "western"] })).not.toContain("Q25188");
      expect(await narrow({ years: [2010, 2010] })).toContain("Q25188");
      expect(await narrow({ years: [2011, null] })).not.toContain("Q25188");
      expect(await narrow({ years: [null, 2009] })).not.toContain("Q25188");
      expect(await narrow({ mine: { userId, status: "complete", ratings: [70, 90] } })).toEqual([
        "Q25188",
      ]);
      expect(await narrow({ mine: { userId, status: "next" } })).toEqual([]);
      expect(await narrow({ mine: { userId, ratings: [81, null] } })).toEqual([]);
    }
    await db.delete(users).where(eq(users.id, userId));
  });

  it("finds a title despite a typo", async () => {
    expect(await search("incepton")).toContain("Q25188");
    expect(await search("spirited awya")).toContain("Q155653");
  });

  it("finds a title from a word in the middle", async () => {
    expect(await search("immigrant")).toContain("Q1070468");
    expect(await search("reunion")).toContain("Q106639064");
  });

  it("finds a word from the middle by the word lookup, without the trigram scan", async () => {
    const db = getDb();
    const steps: string[] = [];
    const ids = await searchWorkIds(db, "reunion", {}, (step) => steps.push(step));
    const [reunion] = await db
      .select({ id: works.id })
      .from(works)
      .where(inArray(works.wikidataId, ["Q106639064"]));
    expect(ids).toContain(reunion.id);
    expect(steps).toContain("word");
    // A work removed takes its word rows with it.
    const [{ orphans }] = await db.execute<{ orphans: number }>(
      sql`select count(*)::int as orphans from work_search_words w
          where not exists (select 1 from work_search s where s.work_id = w.work_id)`,
    );
    expect(orphans).toBe(0);
  });

  it("cuts search into pages that follow one another, and says when one is the last", async () => {
    // "the" is in two of this test's own titles, so the test holds on an empty database too:
    // one to a page.
    const first = await searchWorkRows("the", {}, { limit: 1 });
    const second = await searchWorkRows("the", {}, { limit: 1, offset: 1 });
    const both = await searchWorkRows("the", {}, { limit: 2 });
    expect(first.items).toHaveLength(1);
    expect(first.more).toBe(true);
    expect([...first.items, ...second.items].map((work) => work.id)).toEqual(
      both.items.map((work) => work.id),
    );
    // Past the end there is nothing, and nothing more.
    expect(await searchWorkRows("inception", {}, { limit: 50, offset: 50 })).toEqual({
      items: [],
      more: false,
    });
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

  it("does not let another name of a title pass for its own", async () => {
    // As The Return, which is also "Return", stood above The Return of the King for "return".
    const db = getDb();
    const idOf = async (qid: string) =>
      (await db.select({ id: works.id }).from(works).where(eq(works.wikidataId, qid)))[0].id;
    await db.insert(workSearch).values({
      workId: await idOf("Q4444"),
      term: "zzyzxalias",
      type: "movie",
      rank: 995_000_000,
    });
    await db.insert(workSearchWords).values({
      workId: await idOf("Q25188"),
      word: "zzyzxalias",
      type: "movie",
      rank: 999_800_000,
    });
    expect(await search("zzyzxalias")).toEqual(["Q25188", "Q4444"]);
  });

  it("applies the type filter: an anime movie is anime, not a movie", async () => {
    expect(await search("spirited", { type: "anime" })).toContain("Q155653");
    expect(await search("spirited", { type: "movie" })).not.toContain("Q155653");
    expect(await search("inception", { type: "anime" })).not.toContain("Q25188");
  });

  it("returns nothing for empty or punctuation-only input", async () => {
    expect(await searchWorkIds(getDb(), "")).toEqual([]);
    expect(await searchWorkIds(getDb(), " …!? ")).toEqual([]);
  });

  it("finds a work by the name of who made it or is in it, not of its publisher", async () => {
    const db = getDb();
    const people = [
      { wikidataId: "Q999000011", name: "Christopher Zzyzxnolan" },
      { wikidataId: "Q999000012", name: "Leonardo Zzyzxcaprio" },
      { wikidataId: "Q999000013", name: "Zzyzxwarner Pictures" },
    ];
    const links = [
      { workWikidataId: "Q25188", role: "director", entityWikidataId: "Q999000011", ordinal: 0 },
      { workWikidataId: "Q25188", role: "cast", entityWikidataId: "Q999000012", ordinal: 0 },
      { workWikidataId: "Q25188", role: "publisher", entityWikidataId: "Q999000013", ordinal: 0 },
    ] as const;
    const ids = people.map((person) => person.wikidataId);
    await db.delete(namedEntities).where(inArray(namedEntities.wikidataId, ids));
    try {
      await db.insert(namedEntities).values(people);
      await db.insert(workEntities).values([...links]);
      // As the names stage does when it first names somebody.
      await addNameWords(db, people);
      expect(await search("zzyzxnolan")).toEqual(["Q25188"]);
      expect(await search("Christopher Zzyzxnolan")).toEqual(["Q25188"]);
      // A slip in a name, or a name not finished, is set right.
      expect(await search("cristopher zzyzxnolam")).toEqual(["Q25188"]);
      expect(await search("leonardo zzyzxcap")).toEqual(["Q25188"]);
      expect(await search("zzyzxwarner picturs")).toEqual([]);

      // Somebody in it has a row for their whole name only, not for each word of it.
      expect(await search("leonardo zzyzxcaprio")).toEqual(["Q25188"]);
      const [{ rows }] = await db.execute<{ rows: number }>(
        sql`select count(*)::int as rows from work_search_words where word = 'zzyzxcaprio'`,
      );
      expect(rows).toBe(0);
      expect(await search("zzyzxwarner pictures")).toEqual([]);

      // Writing the work's words again keeps the name's among them.
      const [work] = await db
        .select({ id: works.id })
        .from(works)
        .where(eq(works.wikidataId, "Q25188"));
      await refreshSearchWords(db, [work.id]);
      expect(await search("zzyzxnolan")).toEqual(["Q25188"]);
      expect(await search("zzyzxwarner")).toEqual([]);
    } finally {
      await db.delete(workEntities).where(inArray(workEntities.entityWikidataId, ids));
      await db.delete(namedEntities).where(inArray(namedEntities.wikidataId, ids));
    }
  });

  it("is not fooled by LIKE wildcards in the query", async () => {
    expect(await search("%")).toEqual([]);
  });
});

describe("abbreviation search", () => {
  // Made-up ids carrying real fixture data, so a catalog already in the database is left alone.
  const id = (n: number) => `Q9900000007${String(n).padStart(2, "0")}`;
  const [RINGS, TOWERS, HOBBIT, SAGA, IT, IN_TIME, LOTTERY, ANDREAS, LATER] = [
    1, 2, 3, 4, 5, 6, 7, 8, 9,
  ].map(id);
  const MADE_UP = [RINGS, TOWERS, HOBBIT, IT, IN_TIME, LOTTERY, ANDREAS];

  function film(wikidataId: string, title: string, over: Partial<ClassifiedWork> = {}) {
    const result = classify(entities.Q25188, refsJson as Refs);
    if (!result.ok || !isWork(result.item)) throw new Error("fixture rejected");
    return {
      ...result.item,
      wikidataId,
      title,
      originalTitle: null,
      titles: [],
      externalIds: [],
      collections: [],
      relations: [],
      ...over,
    };
  }
  const saga = (wikidataId: string, title: string, aliases: string[]): Classified => ({
    kind: "collection",
    wikidataId,
    type: "series",
    title,
    description: null,
    aliases,
    sitelinks: 3,
    wikidataRevision: 1,
  });

  async function find(query: string): Promise<string[]> {
    const db = getDb();
    const ids = await searchWorkIds(db, query);
    if (ids.length === 0) return [];
    const rows = await db
      .select({ id: works.id, wikidataId: works.wikidataId })
      .from(works)
      .where(inArray(works.id, ids));
    const qid = new Map(rows.map((r) => [r.id, r.wikidataId]));
    return ids.map((i) => qid.get(i) as string).filter((q) => MADE_UP.includes(q));
  }

  const clear = async () => {
    await getDb().delete(works).where(inArray(works.wikidataId, MADE_UP));
    await getDb()
      .delete(collections)
      .where(inArray(collections.wikidataId, [SAGA, LATER]));
  };

  beforeAll(async () => {
    await clear();
    await loadWorks([
      // The collection comes after its members here, and before them for the second one.
      film(RINGS, "The Lord of the Rings: The Fellowship of the Ring", { sitelinks: 90 }),
      film(TOWERS, "The Lord of the Rings: The Two Towers", {
        sitelinks: 80,
        collections: [{ id: SAGA, ordinal: 2 }],
      }),
      film(HOBBIT, "An Unexpected Journey", {
        sitelinks: 70,
        collections: [{ id: SAGA, ordinal: 3 }],
      }),
      film(IT, "It", { sitelinks: 10 }),
      film(IN_TIME, "In Time", { sitelinks: 90 }),
      film(LOTTERY, "Lottery Ticket", { sitelinks: 95 }),
      film(ANDREAS, "Grand Theft Auto: San Andreas", { sitelinks: 90 }),
      saga(SAGA, "Middle-earth films", ["Saga de Tolkien", "TKS"]),
    ]);
  });
  afterAll(clear);

  it("finds a title by the initials of its name", async () => {
    // Near misses may follow ("Lottery Ticket"); the abbreviation's own works come first.
    expect((await find("lotr")).slice(0, 2)).toEqual([RINGS, TOWERS]);
    expect((await find("LotR")).slice(0, 2)).toEqual([RINGS, TOWERS]);
    expect((await find("gta"))[0]).toBe(ANDREAS);
  });

  it("lets the rest of the title be typed after the initials", async () => {
    expect((await find("lotr the two"))[0]).toBe(TOWERS);
    expect((await find("gta san"))[0]).toBe(ANDREAS);
  });

  it("finds the members of a collection by its name, its initials and a short alias", async () => {
    expect(await find("middle earth films")).toEqual([TOWERS, HOBBIT]);
    expect(await find("mef")).toEqual([TOWERS, HOBBIT]);
    expect(await find("tks")).toEqual([TOWERS, HOBBIT]);
    expect(await find("saga de tolkien")).toEqual([]);
  });

  it("keeps a real title above a better-known abbreviation", async () => {
    expect(await find("it")).toEqual([IT, IN_TIME]);
  });

  it("matches an abbreviation only when it is typed in full", async () => {
    expect(await find("me")).not.toContain(HOBBIT);
    expect(await find("mefx")).not.toContain(HOBBIT);
    expect(await find("middle earth")).toEqual([]);
  });

  it("follows a collection that is renamed after its members were loaded", async () => {
    await loadWorks([saga(SAGA, "Legendarium films", ["LGD"])]);
    expect(await find("lgd")).toEqual([TOWERS, HOBBIT]);
    expect(await find("legendarium films")).toEqual([TOWERS, HOBBIT]);
    expect(await find("tks")).toEqual([]);
    expect(await find("mef")).toEqual([]);
    expect((await find("lotr")).slice(0, 2)).toEqual([RINGS, TOWERS]);
  });
});
