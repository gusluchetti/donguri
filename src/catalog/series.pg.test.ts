import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, episodes, seasons, users, works } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { getEntry, saveEntry } from "~/features/entries/entries.data";
import { episodesOfSeason, seasonsOf } from "~/features/works/works.data";
import { type Classified, type ClassifiedSeason, classify, type Refs } from "./classify";
import entitiesJson from "./fixtures/entities.json";
import refsJson from "./fixtures/refs.json";
import { loadWorks, newTally, removeWorks } from "./load";
import { applyEpisodeItems, applyMalIds, type EpisodeRow, replaceEpisodes } from "./update";
import type { WikidataEntity } from "./wikidata";

const entities = entitiesJson as unknown as Record<string, WikidataEntity>;
// Made-up ids carrying real fixture data, so a catalog already in the database is left alone.
const SERIES = "Q990000000030";
const ANIME = "Q990000000034";
const SEASON_1 = "Q990000000035";
const MADE_UP = ["Q990000000031", "Q990000000032", "Q990000000033"];

function fixture(id: string): Classified {
  const result = classify(entities[id], refsJson as Refs);
  if (!result.ok) throw new Error(`${id} rejected`);
  return result.item;
}
const season = (over: Partial<ClassifiedSeason>): ClassifiedSeason => ({
  ...(fixture("Q1582890") as ClassifiedSeason),
  wikidataId: SEASON_1,
  seriesWikidataId: SERIES,
  ...over,
});
const series = (): Classified => ({ ...fixture("Q1079"), wikidataId: SERIES });
const anime = (): Classified => ({ ...fixture("Q101244908"), wikidataId: ANIME });
const work = async (id: string) => {
  const [row] = await getDb().select().from(works).where(eq(works.wikidataId, id));
  return row;
};

const cleanup = async () => {
  const db = getDb();
  await db.delete(works).where(inArray(works.wikidataId, [SERIES, ANIME]));
  await db.delete(seasons).where(inArray(seasons.wikidataId, [SEASON_1, ...MADE_UP]));
  await db.delete(episodes).where(inArray(episodes.seasonWikidataId, MADE_UP));
};

describe("series and seasons", () => {
  beforeAll(cleanup);
  afterAll(cleanup);

  it("loads a series with its counts and run, and a season that arrived first", async () => {
    // The season comes before its series, as it can in a dump.
    const counts = await loadWorks([season({}), series(), anime()]);
    expect(counts).toMatchObject({ upserted: 2, seasons: 1 });
    expect(await work(SERIES)).toMatchObject({
      kind: "tv",
      type: "tv",
      title: "Breaking Bad",
      releaseDate: "2008-01-20",
      endDate: "2013-09-29",
      episodeCount: 62,
      seasonCount: 5,
    });

    const again = await loadWorks([season({}), series(), anime()]);
    expect(again).toMatchObject({ upserted: 0, seasons: 0, unchanged: 3 });
  });

  it("lists seasons in order, one per number, preferring the one that counts episodes", async () => {
    await loadWorks([
      season({ wikidataId: MADE_UP[0], number: 2, episodeCount: 13, title: "Season 2" }),
      season({ wikidataId: MADE_UP[1], number: 2, episodeCount: null, title: "Duplicate" }),
      season({ wikidataId: MADE_UP[2], number: 0, episodeCount: null, title: "Specials" }),
    ]);
    const listed = await seasonsOf(await work(SERIES));
    expect(listed.map((s) => [s.seasonNumber, s.episodeCount, s.dataSource])).toEqual([
      [0, null, "wikidata"],
      [1, 7, "wikidata"],
      [2, 13, "wikidata"],
    ]);
  });

  it("offers a series without season items as one run of its episodes", async () => {
    expect(await seasonsOf(await work(ANIME))).toEqual([
      {
        id: `${ANIME}-all`,
        seasonNumber: 1,
        episodeCount: 26,
        title: null,
        dataSource: "total",
        fromTvmaze: false,
      },
    ]);
  });

  it("counts episode items for a season that states no episode count", async () => {
    // Season 0 has no count of its own; season 2 does, and keeps it.
    const changed = await applyEpisodeItems(
      new Map([
        [MADE_UP[2], 4],
        [MADE_UP[0], 99],
        ["Q990000000039", 5],
      ]),
    );
    expect(changed).toBe(2);
    const listed = await seasonsOf(await work(SERIES));
    expect(listed.map((s) => [s.seasonNumber, s.episodeCount])).toEqual([
      [0, 4],
      [1, 7],
      [2, 13],
    ]);
    expect(
      await applyEpisodeItems(
        new Map([
          [MADE_UP[2], 4],
          [MADE_UP[0], 99],
        ]),
      ),
    ).toBe(0);
  });

  it("keeps the MyAnimeList ids each season has, and drops those it no longer does", async () => {
    const idsOf = async () =>
      (
        await getDb()
          .select({ malIds: seasons.malIds })
          .from(seasons)
          .where(inArray(seasons.wikidataId, [MADE_UP[0], MADE_UP[1]]))
          .orderBy(seasons.wikidataId)
      ).map((row) => row.malIds);
    const listed = new Map([
      [MADE_UP[0], ["11", "12"]],
      [MADE_UP[1], ["13"]],
      ["Q990000000039", ["14"]],
    ]);
    await applyMalIds(listed);
    expect(await idsOf()).toEqual([["11", "12"], ["13"]]);
    expect(await applyMalIds(listed)).toBe(0);
    await applyMalIds(new Map([[MADE_UP[1], ["13"]]]));
    expect(await idsOf()).toEqual([[], ["13"]]);
  });

  it("lists a season's episodes by number, and replaces them a season at a time", async () => {
    const episode = (n: number, over: Partial<EpisodeRow> = {}): EpisodeRow => ({
      wikidataId: `Q9900000008${String(n).padStart(2, "0")}`,
      seasonWikidataId: MADE_UP[2],
      number: n,
      title: `Episode ${n}`,
      airDate: `2008-01-${String(n).padStart(2, "0")}`,
      ...over,
    });
    await replaceEpisodes(
      [MADE_UP[2]],
      [
        episode(2),
        episode(1),
        // Two items claiming number 2, and one that cannot be placed.
        episode(12, { number: 2, title: "Duplicate" }),
        episode(13, { number: null, title: "Unnumbered" }),
      ],
    );
    expect(await episodesOfSeason(MADE_UP[2])).toEqual([
      { number: 1, title: "Episode 1", airDate: "2008-01-01" },
      { number: 2, title: "Episode 2", airDate: "2008-01-02" },
    ]);
    expect(await episodesOfSeason(SEASON_1)).toEqual([]);

    // Wikidata now lists one episode, renamed: the rest go.
    await replaceEpisodes([MADE_UP[2]], [episode(1, { title: "Pilot", airDate: null })]);
    expect(await episodesOfSeason(MADE_UP[2])).toEqual([
      { number: 1, title: "Pilot", airDate: null },
    ]);

    // A batch read in halves can bring the same episode twice: the last one read is kept.
    await replaceEpisodes(
      [MADE_UP[2]],
      [episode(1, { title: "Pilot" }), episode(1, { title: "Pilot, read again" })],
    );
    expect(await episodesOfSeason(MADE_UP[2])).toEqual([
      { number: 1, title: "Pilot, read again", airDate: "2008-01-01" },
    ]);
  });

  it("removes a season that is gone from Wikidata, with its episodes", async () => {
    const tally = newTally();
    await removeWorks([MADE_UP[1], MADE_UP[2]], tally);
    expect(tally.removed).toBe(2);
    expect((await seasonsOf(await work(SERIES))).map((s) => s.seasonNumber)).toEqual([1, 2]);
    expect(
      await getDb().select().from(episodes).where(eq(episodes.seasonWikidataId, MADE_UP[2])),
    ).toEqual([]);
  });
});

describe("episode progress on an entry", () => {
  let userId: string;
  beforeAll(async () => {
    userId = (
      await signInWithIdentity(getDb(), {
        provider: "google",
        subject: `series-test-${crypto.randomUUID()}`,
        handle: "bea",
      })
    ).userId;
  });
  afterAll(async () => {
    await getDb().delete(users).where(eq(users.id, userId));
  });

  it("stores which episodes were watched, and clears them", async () => {
    const db = getDb();
    const watched = { "1": { "1": "2024-05-01", "2": "2024-05-02" } };
    await saveEntry(db, userId, {
      wikidataId: SERIES,
      status: "current",
      times: [{ done: false, episodes: watched }],
      episodeProgress: 2,
    });
    expect(await getEntry(db, userId, SERIES)).toMatchObject({
      times: [{ done: false, episodes: watched }],
      episodeProgress: 2,
    });

    const none = [{ done: false, episodes: {} }];
    await saveEntry(db, userId, { wikidataId: SERIES, status: "current", times: none });
    expect(await getEntry(db, userId, SERIES)).toMatchObject({
      times: none,
      episodeProgress: null,
    });
    expect((await db.select().from(entries).where(eq(entries.userId, userId))).length).toBe(1);
  });
});
