import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { workPopularity, workSearch, works } from "~/db/schema";
import { listWorkRows } from "~/features/works/works.data";
import { madeUp } from "./fixtures/works";
import { loadWorks } from "./load";
import {
  MOVED,
  rescore,
  SITELINKS_FULL,
  searchRank,
  storeViews,
  worksAddedSince,
} from "./popularity";

// Made-up ids, so a catalog already in the database is left alone. Scores are places among
// every work of the kind, so the tests compare these three with each other, not with numbers.
const CLASSIC = "Q990000000071";
const NEW_HIT = "Q990000000072";
const OBSCURE = "Q990000000073";
const IDS = [CLASSIC, NEW_HIT, OBSCURE];
const MANGA = ["Q990000000074", "Q990000000075"];
const COMIC = "Q990000000076";

const fixture = (wikidataId: string, title: string, sitelinks: number, year?: number) =>
  madeUp(wikidataId, title, {
    kind: "game",
    type: "game",
    sitelinks,
    ...(year && { releaseDate: `${year}-01-01`, releasePrecision: "year" }),
  });

const cleanup = () =>
  getDb()
    .delete(works)
    .where(inArray(works.wikidataId, [...IDS, ...MANGA, COMIC]));

async function stored(wikidataId: string) {
  const [row] = await getDb()
    .select({ id: works.id, views: workPopularity.views, score: workPopularity.score })
    .from(works)
    .innerJoin(workPopularity, eq(workPopularity.workId, works.id))
    .where(eq(works.wikidataId, wikidataId));
  return row;
}

describe("popularity scores", () => {
  beforeAll(cleanup);
  afterAll(cleanup);

  it("scores a work as soon as it is loaded, from sitelinks alone when nothing else is known", async () => {
    await loadWorks([
      fixture(CLASSIC, "Zzpop Classic", 120),
      fixture(NEW_HIT, "Zzpop New Hit", 40),
      fixture(OBSCURE, "Zzpop Obscure", 1),
    ]);
    const [classic, hit, obscure] = await Promise.all(IDS.map(stored));
    expect(classic.score).toBeGreaterThan(hit.score as number);
    expect(hit.score).toBeGreaterThan(obscure.score as number);
  });

  it("lets this year's views lift a work past one that is only widely written about", async () => {
    const changed = await storeViews(
      new Map([
        [CLASSIC, 30_000],
        [NEW_HIT, 40_000_000],
      ]),
    );
    expect(changed).toBe(2);
    await rescore();
    const [classic, hit, obscure] = await Promise.all(IDS.map(stored));
    expect(hit.views).toBe(40_000_000);
    expect(hit.score).toBeGreaterThan(classic.score as number);
    expect(classic.score).toBeGreaterThan(obscure.score as number);
  });

  it("ranks manga apart from the other comics", async () => {
    const comic = (id: string, type: "manga" | "comic", sitelinks: number) =>
      madeUp(id, `Zzpop ${id}`, { kind: "comic", type, sitelinks });
    await loadWorks([comic(COMIC, "comic", 90)]);
    const alone = await stored(COMIC);
    await loadWorks(MANGA.map((id) => comic(id, "manga", 100)));
    await rescore();
    // Both manga are better known than it, and take no place from it.
    expect((await stored(COMIC)).score).toBe(alone.score);
  });

  it("gives search the same numbers, and the lists the same order", async () => {
    const db = getDb();
    const hit = await stored(NEW_HIT);
    const rows = await db.select().from(workSearch).where(eq(workSearch.workId, hit.id));
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.rank))).toEqual(new Set([searchRank(hit.score)]));

    // Page by page to the end of the kind, however many games the database already holds.
    const listed: string[] = [];
    for (let page = 0; page < 2000; page++) {
      const { items, more } = await listWorkRows({ type: "game" }, { limit: 7, offset: page * 7 });
      listed.push(...items.map((work) => work.wikidataId));
      if (!more) break;
    }
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.filter((id) => IDS.includes(id))).toEqual([NEW_HIT, CLASSIC, OBSCURE]);
  });

  it("keeps a work's place in search when its rows are written again", async () => {
    const db = getDb();
    await loadWorks([{ ...fixture(NEW_HIT, "Zzpop New Hit Renamed", 40), runtimeMinutes: 5 }]);
    const hit = await stored(NEW_HIT);
    const rows = await db.select().from(workSearch).where(eq(workSearch.workId, hit.id));
    expect(rows.some((row) => row.term.includes("renamed"))).toBe(true);
    expect(new Set(rows.map((row) => row.rank))).toEqual(new Set([searchRank(hit.score)]));
  });

  it("puts right the genres kept beside a score", async () => {
    const db = getDb();
    const { id } = await stored(CLASSIC);
    const beside = async () => {
      const [row] = await db
        .select({ genres: workPopularity.genres })
        .from(workPopularity)
        .where(eq(workPopularity.workId, id));
      return row.genres;
    };
    const [{ genres }] = await db.select().from(works).where(eq(works.id, id));
    // As a version from before the column leaves it: written on the work alone.
    await db
      .update(works)
      .set({ genres: ["horror"] })
      .where(eq(works.id, id));
    await rescore();
    expect(await beside()).toEqual(["horror"]);
    await db.update(works).set({ genres }).where(eq(works.id, id));
    await rescore();
    expect(await beside()).toEqual(genres);
  });

  it("leaves a stored score alone until the work has really moved", async () => {
    const db = getDb();
    const classic = await stored(CLASSIC);
    const score = classic.score as number;
    const set = (score: number) =>
      db.update(workPopularity).set({ score }).where(eq(workPopularity.workId, classic.id));
    // A hair off (half of what counts as moving): not worth a write.
    const drifted = score - (MOVED / 2) * (1 - score);
    await set(drifted);
    expect((await rescore()).scoresMoved).toBe(0);
    expect((await stored(CLASSIC)).score).toBe(drifted);
    // Well off: written again, and search follows.
    await set(score - 3 * MOVED * (1 - score));
    const counts = await rescore();
    expect(counts.scoresMoved).toBe(1);
    expect((await stored(CLASSIC)).score).toBe(score);
    const rows = await db.select().from(workSearch).where(eq(workSearch.workId, classic.id));
    expect(new Set(rows.map((row) => row.rank))).toEqual(new Set([searchRank(score)]));
  });

  it("clears the views of a work the next file no longer lists", async () => {
    expect(await storeViews(new Map([[NEW_HIT, 40_000_000]]))).toBe(1);
    expect((await stored(CLASSIC)).views).toBe(0);
    const [{ unscored }] = await getDb().execute<{ unscored: number }>(
      sql`select count(*)::int as unscored from works w
          where not exists (select 1 from work_popularity p where p.work_id = w.id and p.score is not null)`,
    );
    expect(unscored).toBe(0);
  });

  it("stops counting sitelinks at the cap, so views decide between two works known everywhere", async () => {
    await loadWorks([
      fixture(CLASSIC, "Zzpop Classic", SITELINKS_FULL + 80),
      fixture(NEW_HIT, "Zzpop New Hit", SITELINKS_FULL),
    ]);
    await storeViews(
      new Map([
        [CLASSIC, 1000],
        [NEW_HIT, 2000],
      ]),
    );
    await rescore();
    const [classic, hit] = await Promise.all([CLASSIC, NEW_HIT].map(stored));
    expect(hit.score).toBeGreaterThan(classic.score as number);
  });

  it("tells apart the first of each kind, so the list of every kind has one opening title", async () => {
    const [top] = await getDb().execute<{ works: number; scores: number }>(
      sql`select count(*)::int as works, count(distinct score)::int as scores
          from work_popularity where score > 1 - 1e-9`,
    );
    expect(top.works).toBeGreaterThan(0);
    expect(top.scores).toBe(top.works);
  });

  it("lists by year, the best known of a year first", async () => {
    // Years before any real work, so these three open the list from the oldest.
    await loadWorks([
      fixture(CLASSIC, "Zzpop Classic", 60, 1802),
      fixture(NEW_HIT, "Zzpop New Hit", 90, 1801),
      fixture(OBSCURE, "Zzpop Obscure", 1, 1801),
    ]);
    const first = await listWorkRows({ type: "game" }, { limit: 2, sort: "oldest" });
    const second = await listWorkRows({ type: "game" }, { limit: 2, sort: "oldest", offset: 2 });
    const listed = [...first.items, ...second.items].map((work) => work.wikidataId);
    expect(listed.slice(0, 3)).toEqual([NEW_HIT, OBSCURE, CLASSIC]);
  });

  it("opens the newest with this year, not with what is announced for later", async () => {
    const thisYear = new Date().getUTCFullYear();
    await loadWorks([
      fixture(CLASSIC, "Zzpop Classic", 60, thisYear + 900),
      fixture(NEW_HIT, "Zzpop New Hit", 90, thisYear),
      fixture(OBSCURE, "Zzpop Obscure", 1, thisYear),
    ]);
    const listed: string[] = [];
    for (let page = 0; page < 2000 && !listed.includes(OBSCURE); page++) {
      const { items, more } = await listWorkRows(
        { type: "game" },
        { limit: 7, sort: "newest", offset: page * 7 },
      );
      expect(items.every((work) => Number(work.releaseDate?.slice(0, 4)) <= thisYear)).toBe(true);
      listed.push(...items.map((work) => work.wikidataId));
      if (!more) break;
    }
    expect(listed.filter((id) => IDS.includes(id))).toEqual([NEW_HIT, OBSCURE]);
  });

  it("counts the works added since a moment, which is what sends the job back to the views file", async () => {
    const [{ at }] = await getDb().execute<{ at: string }>(
      sql`select to_char(min(created_at), 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at
          from works where wikidata_id = any(${sql.param(IDS)}::text[])`,
    );
    const first = new Date(at);
    // The three of this file, at least; none after now.
    expect(await worksAddedSince(new Date(first.getTime() - 1000))).toBeGreaterThanOrEqual(3);
    expect(await worksAddedSince(new Date(Date.now() + 60_000))).toBe(0);
  });
});
