import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { igdbGames, workPopularity, works } from "~/db/schema";
import { type ClassifiedWork, classify, isWork, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { storeIgdb } from "./igdb";
import { loadWorks } from "./load";
import { rescore, storeViews } from "./popularity";
import type { WikidataEntity } from "./wikidata";

// Made-up ids, so a catalog already in the database is left alone. Scores are places among
// every game, so the tests compare these with each other, not with numbers.
const KNOWN = "Q990000000081";
const PLAYED = "Q990000000082";
const VISITED = "Q990000000083";
const UNHEARD = "Q990000000084";
const IDS = [KNOWN, PLAYED, VISITED, UNHEARD];

function game(wikidataId: string, title: string, sitelinks: number): ClassifiedWork {
  const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
  const result = classify(entities.Q25188, refsJson as Refs);
  if (!result.ok || !isWork(result.item)) throw new Error("fixture rejected");
  return {
    ...result.item,
    wikidataId,
    kind: "game",
    isAnime: false,
    title,
    originalTitle: null,
    titles: [],
    externalIds: [],
    collections: [],
    sitelinks,
  };
}

const cleanup = () => getDb().delete(works).where(inArray(works.wikidataId, IDS));

async function stored(wikidataId: string) {
  const [row] = await getDb()
    .select({
      id: works.id,
      score: workPopularity.score,
      lists: igdbGames.lists,
      visits: igdbGames.visits,
    })
    .from(works)
    .innerJoin(workPopularity, eq(workPopularity.workId, works.id))
    .leftJoin(igdbGames, eq(igdbGames.workId, works.id))
    .where(eq(works.wikidataId, wikidataId));
  return row;
}

describe("IGDB's numbers in the score", () => {
  beforeAll(async () => {
    await cleanup();
    await loadWorks([
      game(KNOWN, "Zzigdb Known", 90),
      game(PLAYED, "Zzigdb Played", 0),
      game(VISITED, "Zzigdb Visited", 0),
      game(UNHEARD, "Zzigdb Unheard", 0),
    ]);
    await storeViews(new Map([[KNOWN, 30_000_000]]));
    await rescore();
  });
  afterAll(cleanup);

  it("orders the games nobody wrote about: on lists first, then visited, then unheard of", async () => {
    const [known, played, visited] = await Promise.all([KNOWN, PLAYED, VISITED].map(stored));
    const changed = await storeIgdb(
      new Map([
        // IGDB knows the famous one and its people pass it by: that takes nothing from it.
        [known.id, { lists: 0, visits: 0 }],
        [played.id, { lists: 800, visits: 3 }],
        [visited.id, { lists: 0, visits: 40 }],
      ]),
      IDS,
    );
    expect(changed).toBe(3);
    await rescore();
    const [k, p, v, u] = await Promise.all(IDS.map(stored));
    expect(k.score).toBeGreaterThan(p.score as number);
    expect(p.score).toBeGreaterThan(v.score as number);
    expect(v.score).toBeGreaterThan(u.score as number);
    expect(p.lists).toBe(800);
    // Unheard of is not zero lists: IGDB has no page for it.
    expect(u.lists).toBeNull();
  });

  it("forgets the numbers of a game IGDB no longer has", async () => {
    const played = await stored(PLAYED);
    const changed = await storeIgdb(new Map([[played.id, { lists: 800, visits: 3 }]]), IDS);
    // The famous one and the visited one lose theirs; the played one is as it was.
    expect(changed).toBe(2);
    expect((await stored(VISITED)).visits).toBeNull();
    expect((await stored(PLAYED)).lists).toBe(800);
  });
});
