import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import {
  activityDays,
  entities,
  entries,
  seasons,
  users,
  workEntities,
  workExternalIds,
  workSearch,
  works,
} from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { getEntry, listEntries, saveEntry } from "~/features/entries/entries.data";
import { countWatchedEpisodes } from "~/features/entries/entries.tracking";
import { searchKey } from "~/lib/search";
import type { ImportRow } from "./import";
import {
  addedByImport,
  beginImport,
  importTitles,
  lastImport,
  matchRows,
  seasonInTitle,
  undoImport,
} from "./import.data";

const db = getDb();
// Made-up ids, so a catalog already in the database is left alone.
const FILM = "Q990000000100";
const TWIN = "Q990000000101";
const REMAKE = "Q990000000102";
const SHOW = "Q990000000103";
const SEASONS = ["Q990000000104", "Q990000000105"];
const NAME = "Zzyx Import Film";
const SHOW_NAME = "Zzyx Import Show";
let userId: string;

const row = (over: Partial<ImportRow>): ImportRow => ({
  title: NAME,
  year: null,
  kinds: ["movie"],
  ids: [],
  status: "done",
  rating: null,
  times: [{ done: true }],
  ...over,
});
const clear = async () => {
  await db.delete(works).where(inArray(works.wikidataId, [FILM, TWIN, REMAKE, SHOW]));
  await db.delete(seasons).where(inArray(seasons.wikidataId, SEASONS));
};

beforeAll(async () => {
  await clear();
  const identity = {
    provider: "google" as const,
    subject: `import-${crypto.randomUUID()}`,
    handle: "i",
  };
  userId = (await signInWithIdentity(db, identity)).userId;
  const made = await db
    .insert(works)
    .values([
      {
        wikidataId: FILM,
        kind: "movie",
        type: "movie",
        title: NAME,
        releaseDate: "1999-03-01",
        releasePrecision: "day" as const,
        sitelinks: 9,
      },
      {
        wikidataId: TWIN,
        kind: "movie",
        type: "movie",
        title: NAME,
        releaseDate: "2010-03-01",
        releasePrecision: "day" as const,
      },
      {
        wikidataId: REMAKE,
        kind: "movie",
        type: "movie",
        title: NAME,
        releaseDate: "2010-09-01",
        releasePrecision: "day" as const,
      },
      {
        wikidataId: SHOW,
        kind: "tv",
        type: "anime",
        title: SHOW_NAME,
        releaseDate: "2015-01-01",
        releasePrecision: "day" as const,
      },
    ])
    .returning({
      id: works.id,
      wikidataId: works.wikidataId,
      title: works.title,
      type: works.type,
    });
  const idOf = (id: string) => made.find((work) => work.wikidataId === id)?.id ?? "";
  await db
    .insert(workSearch)
    .values(made.map(({ id, title, type }) => ({ workId: id, term: searchKey(title), type })));
  await db.insert(workExternalIds).values([
    { workId: idOf(FILM), source: "imdb", value: "tt990000100" },
    { workId: idOf(SHOW), source: "mal", value: "990000001" },
  ]);
  await db.insert(seasons).values(
    SEASONS.map((wikidataId, i) => ({
      wikidataId,
      seriesWikidataId: SHOW,
      number: i + 1,
      title: `${SHOW_NAME} ${i + 1}`,
      episodeCount: 12,
      malIds: [`99000000${i + 1}`],
    })),
  );
});
afterAll(async () => {
  await db.delete(users).where(eq(users.id, userId));
  await clear();
});

describe("finding a file's titles", () => {
  it("goes by id first, whatever the name says", async () => {
    const ids = [{ source: "imdb", value: "tt990000100" }];
    const [match] = await matchRows(db, [row({ title: "Something Else", ids })]);
    expect(match).toMatchObject({ sure: true, candidates: [{ id: FILM, season: null }] });
  });

  it("finds the season of a show by its own MyAnimeList id", async () => {
    const mal = (value: string) => row({ kinds: ["tv", "movie"], ids: [{ source: "mal", value }] });
    const matches = await matchRows(db, [mal("990000001"), mal("990000002")]);
    expect(
      matches.map(({ sure, candidates }) => [sure, candidates[0].id, candidates[0].season]),
    ).toEqual([
      [true, SHOW, 1],
      [true, SHOW, 2],
    ]);
  });

  it("takes name and year when only one title has both, and asks otherwise", async () => {
    const [one, two, none, unknown] = await matchRows(db, [
      row({ year: 1999 }),
      row({ year: 2010 }),
      row({}),
      row({ title: "Zzyx Nothing At All", year: 2010 }),
    ]);
    expect(one).toMatchObject({ sure: true, candidates: [{ id: FILM }] });
    expect(two.sure).toBe(false);
    expect(two.candidates.map(({ id }) => id).sort()).toEqual([TWIN, REMAKE]);
    expect([none.sure, none.candidates.length]).toEqual([false, 3]);
    expect(unknown).toEqual({ sure: false, candidates: [] });
  });

  it("offers the show for a season known only by its name", async () => {
    const [match] = await matchRows(db, [row({ title: `${SHOW_NAME} 2nd Season`, kinds: ["tv"] })]);
    expect(match).toMatchObject({ sure: false, candidates: [{ id: SHOW, season: 2 }] });
    expect(seasonInTitle("Show Season 3")).toEqual({ title: "Show", season: 3 });
    expect(seasonInTitle("Show II")).toEqual({ title: "Show", season: 2 });
    expect(seasonInTitle("Show")).toBeNull();
  });
});

describe("finding books and albums", () => {
  const BOOKS = ["Q990000000110", "Q990000000111", "Q990000000112"];
  const [ANN, BOB] = ["Q990000000120", "Q990000000121"];
  const none = async () => new Map<string, string[]>();
  const book = (over: Partial<ImportRow>) => row({ title: "Zzyx Poems", kinds: ["book"], ...over });
  const clearBooks = async () => {
    await db.delete(workEntities).where(inArray(workEntities.workWikidataId, BOOKS));
    await db.delete(works).where(inArray(works.wikidataId, BOOKS));
    await db.delete(entities).where(inArray(entities.wikidataId, [ANN, BOB]));
  };
  beforeAll(async () => {
    await clearBooks();
    const made = await db
      .insert(works)
      .values(
        BOOKS.map((wikidataId, i) => ({
          wikidataId,
          kind: "book" as const,
          type: "book" as const,
          title: "Zzyx Poems",
          releaseDate: `199${i}-01-01`,
          releasePrecision: "year" as const,
        })),
      )
      .returning({ id: works.id });
    await db.insert(workSearch).values(
      made.map(({ id }) => ({
        workId: id,
        term: "zzyx poems",
        kind: "book" as const,
        type: "book" as const,
      })),
    );
    await db
      .insert(workExternalIds)
      .values({ workId: made[2].id, source: "openlibrary", value: "OL990000001W" });
    await db.insert(entities).values([
      { wikidataId: ANN, name: "A. N. Zzyx", searchKey: searchKey("A. N. Zzyx") },
      { wikidataId: BOB, name: "Bob Zzyx", searchKey: searchKey("Bob Zzyx") },
    ]);
    await db.insert(workEntities).values([
      { workWikidataId: BOOKS[0], role: "author", entityWikidataId: ANN, ordinal: 0 },
      { workWikidataId: BOOKS[1], role: "author", entityWikidataId: BOB, ordinal: 0 },
    ]);
  });
  afterAll(clearBooks);

  it("takes MyAnimeList's manga for the manga, not a western comic of the same name", async () => {
    const pair = ["Q990000000113", "Q990000000114"];
    const clear = () => db.delete(works).where(inArray(works.wikidataId, pair));
    await clear();
    const made = await db
      .insert(works)
      .values(
        (["comic", "manga"] as const).map((type, i) => ({
          wikidataId: pair[i],
          kind: "comic" as const,
          type,
          title: "Zzyx Panels",
        })),
      )
      .returning({ id: works.id, type: works.type });
    await db.insert(workSearch).values(
      made.map(({ id, type }) => ({
        workId: id,
        term: "zzyx panels",
        type,
      })),
    );
    const mal = [{ source: "mal_manga", value: "990000001" }];
    const [match] = await matchRows(
      db,
      [row({ title: "Zzyx Panels", kinds: ["comic", "book"], ids: mal })],
      none,
    );
    expect(match.candidates.map(({ id }) => id)).toEqual([pair[1]]);
    await clear();
  });

  it("goes from an edition's ISBN to the book", async () => {
    const asked: string[] = [];
    const find = async (isbns: readonly string[]) => {
      asked.push(...isbns);
      return new Map([["9780000000001", ["OL990000001W", "OL990000009M"]]]);
    };
    const isbn = book({ title: "Other", ids: [{ source: "isbn", value: "9780000000001" }] });
    const [match] = await matchRows(db, [isbn], find);
    expect(match).toMatchObject({ sure: true, candidates: [{ id: BOOKS[2] }] });
    expect(asked).toEqual(["9780000000001"]);
  });

  it("tells books of one name apart by their author, however it is spaced", async () => {
    const [ann, stranger, longer] = await matchRows(
      db,
      [
        book({ by: "A.N. Zzyx" }),
        book({ by: "Somebody Else", year: 1990 }),
        book({ by: "Bob Zzyx", title: "Zzyx Poems: The Second Edition" }),
      ],
      none,
    );
    expect(ann).toMatchObject({ sure: true, candidates: [{ id: BOOKS[0] }] });
    // The year fits and the name does not: that is for the person to say.
    expect(stranger.sure).toBe(false);
    expect(stranger.candidates.map(({ id }) => id)).toEqual([BOOKS[0], BOOKS[2]]);
    expect(longer).toMatchObject({ sure: false, candidates: [{ id: BOOKS[1] }] });
  });
});

describe("importing", () => {
  it("adds, fills gaps, and puts it all back", async () => {
    await saveEntry(db, userId, { wikidataId: TWIN, status: "done", rating: null });
    const mine = await saveEntry(db, userId, {
      wikidataId: REMAKE,
      status: "done",
      rating: 50,
    });
    const twin = await getEntry(db, userId, TWIN);

    await beginImport(db, userId, "myanimelist");
    const seasonRow = (season: number) => ({
      id: SHOW,
      season,
      row: row({ kinds: ["tv"], watched: 12, length: 12, note: "Loved it" }),
    });
    const counts = await importTitles(
      db,
      userId,
      [
        seasonRow(1),
        seasonRow(2),
        { id: TWIN, season: null, row: row({ rating: 80 }) },
        { id: REMAKE, season: null, row: row({ rating: 80 }) },
        { id: "Q990000000199", season: null, row: row({}) },
      ],
      { notes: false },
    );
    expect(counts).toEqual({ added: 1, filled: 1, same: 1 });
    expect(await lastImport(db, userId)).toMatchObject({ source: "myanimelist", titles: 2 });

    const show = await getEntry(db, userId, SHOW);
    expect(show).toMatchObject({
      status: "done",
      marks: ["finished"],
      note: null,
      completedAt: null,
    });
    expect(countWatchedEpisodes(show?.times[0].episodes)).toBe(24);
    expect((await getEntry(db, userId, TWIN))?.rating).toBe(80);
    expect(await getEntry(db, userId, REMAKE)).toEqual(mine);
    // An import is no day of use: it neither starts nor keeps a streak.
    expect(await db.select().from(activityDays).where(eq(activityDays.userId, userId))).toEqual([]);

    expect(await addedByImport(db, userId)).toEqual([SHOW]);
    expect(await undoImport(db, userId)).toBe(2);
    expect(await getEntry(db, userId, SHOW)).toBeNull();
    const back = await getEntry(db, userId, TWIN);
    expect({ ...back, updatedAt: null }).toEqual({ ...twin, updatedAt: null });
    expect(await lastImport(db, userId)).toBeNull();
  });

  it("dates a title by the last day the file gives, and by none when it gives none", async () => {
    await beginImport(db, userId, "myanimelist");
    const times = [{ done: false, startedOn: "2021-04-03" }];
    await importTitles(
      db,
      userId,
      [
        { id: SHOW, season: null, row: row({ kinds: ["tv"], status: "current", times }) },
        { id: FILM, season: null, row: row({}) },
      ],
      { notes: false },
    );
    const show = await getEntry(db, userId, SHOW);
    expect(show?.loggedAt?.toISOString().slice(0, 10)).toBe("2021-04-03");
    expect((await getEntry(db, userId, FILM))?.loggedAt).toBeNull();
    // Newest first, and what has no day comes last.
    const listed = (await listEntries(db, userId)).map(({ entry }) => entry.wikidataId);
    expect(listed.indexOf(SHOW)).toBeLessThan(listed.indexOf(FILM));
    expect(listed.at(-1)).toBe(FILM);
    await undoImport(db, userId);
  });

  it("leaves a title changed since the import alone, and brings notes only when asked", async () => {
    await beginImport(db, userId, "imdb");
    const picks = [
      { id: FILM, season: null, row: row({ note: "Loved it" }) },
      { id: SHOW, season: null, row: row({ kinds: ["tv"], status: "next", times: [] }) },
    ];
    await importTitles(db, userId, picks, { notes: true });
    expect(await getEntry(db, userId, FILM)).toMatchObject({ note: "Loved it", notePublic: false });
    // Sent again after a lost answer: nothing twice.
    expect(await importTitles(db, userId, picks, { notes: true })).toMatchObject({
      added: 0,
      same: 2,
    });
    await saveEntry(db, userId, { wikidataId: FILM, status: "done", rating: 90 });
    expect(await undoImport(db, userId)).toBe(1);
    const left = (await listEntries(db, userId)).map(({ entry }) => entry.wikidataId);
    expect(left).toContain(FILM);
    expect(left).not.toContain(SHOW);
  });

  it("keeps the time played and the last day, takes more later, and puts it back", async () => {
    const played = (minutesPlayed: number, lastOn: string) => ({
      id: FILM,
      season: null,
      row: row({ status: "current", times: [{ done: false }], minutesPlayed, lastOn }),
    });
    const now = async () => {
      const entry = await getEntry(db, userId, FILM);
      return [entry?.minutesPlayed, entry?.loggedAt?.toISOString().slice(0, 10)];
    };
    await db.delete(entries).where(eq(entries.userId, userId));
    await beginImport(db, userId, "steam");
    // Two editions of one game add up.
    const editions = [played(100, "2020-01-02"), played(20, "2021-03-04")];
    await importTitles(db, userId, editions, { notes: false });
    expect(await now()).toEqual([120, "2021-03-04"]);

    await beginImport(db, userId, "steam");
    const again = (minutes: number) =>
      importTitles(db, userId, [played(minutes, "2022-01-01")], { notes: false });
    expect(await again(90)).toMatchObject({ filled: 0, same: 1 });
    expect(await again(300)).toMatchObject({ filled: 1, same: 0 });
    expect(await now()).toEqual([300, "2021-03-04"]);
    await undoImport(db, userId);
    expect(await now()).toEqual([120, "2021-03-04"]);

    // Changing the log by hand leaves it.
    await saveEntry(db, userId, { wikidataId: FILM, status: "done" });
    expect((await now())[0]).toBe(120);
  });
});
