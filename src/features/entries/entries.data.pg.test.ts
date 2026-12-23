import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { ENTRY_MARKS, entries, seasons, users, works } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { timesAfterStatus } from "~/features/entries/entries.tracking";
import {
  addEntry,
  allEntries,
  getEntry,
  knownNow,
  libraryFingerprint,
  listEntries,
  markSeen,
  removeEntry,
  saveEntry,
  saveNote,
  trackedStatuses,
} from "./entries.data";
import { newsOf } from "./entries.news";

const db = getDb();
// Made-up QIDs far outside the real range, so they cannot collide with catalog fixtures.
const IN_CATALOG = "Q990000000001";
const NOT_IN_CATALOG = "Q990000000002";
let userId: string;
let otherUserId: string;

beforeAll(async () => {
  const make = async (name: string) =>
    (
      await signInWithIdentity(db, {
        provider: "google",
        subject: `entries-test-${name}-${crypto.randomUUID()}`,
        handle: name,
      })
    ).userId;
  userId = await make("ann");
  otherUserId = await make("bob");
  await db.delete(works).where(eq(works.wikidataId, IN_CATALOG));
  await db
    .insert(works)
    .values({ wikidataId: IN_CATALOG, kind: "movie", type: "movie", title: "Test Film" });
});

afterAll(async () => {
  await db.delete(users).where(inArray(users.id, [userId, otherUserId]));
  await db.delete(works).where(eq(works.wikidataId, IN_CATALOG));
});

describe("entries", () => {
  it("creates, then changes, one row per user and title", async () => {
    const first = await saveEntry(db, userId, { wikidataId: IN_CATALOG, status: "next" });
    const second = await saveEntry(db, userId, {
      wikidataId: IN_CATALOG,
      status: "current",
      rating: 70,
      isFavorite: true,
      times: [{ done: false, startedOn: "2024-03-02" }],
    });

    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({
      status: "current",
      rating: 70,
      isFavorite: true,
      times: [{ done: false, startedOn: "2024-03-02", rating: 70 }],
      completedAt: null,
    });
    expect(second.createdAt).toEqual(first.createdAt);
    expect(await db.select().from(entries).where(eq(entries.userId, userId))).toHaveLength(1);
  });

  it("stamps completion once, and takes it back only the same day", async () => {
    const done = await saveEntry(db, userId, { wikidataId: IN_CATALOG, status: "complete" });
    expect(done.completedAt).toBeInstanceOf(Date);

    const later = new Date(Date.now() + 60_000);
    const rated = await saveEntry(
      db,
      userId,
      { wikidataId: IN_CATALOG, status: "complete", rating: 95 },
      later,
    );
    expect(rated.completedAt).toEqual(done.completedAt);
    expect(rated.updatedAt).toEqual(later);

    // Complete was a slip: the entry was not completed today.
    const back = await saveEntry(db, userId, { wikidataId: IN_CATALOG, status: "current" });
    expect(back.completedAt).toBeNull();
  });

  it("keeps the moments an entry read from elsewhere knows: added and first done", async () => {
    const title = "Q990000000003";
    const added = new Date("2019-05-01T10:00:00Z");
    const firstDone = new Date("2019-05-03T21:00:00Z");
    const changed = new Date("2024-01-10T08:00:00Z");
    const known = { createdAt: added, completedAt: firstDone };

    const pulled = await saveEntry(
      db,
      userId,
      { wikidataId: title, status: "complete" },
      changed,
      known,
    );
    expect([pulled.createdAt, pulled.completedAt, pulled.updatedAt]).toEqual([
      added,
      firstDone,
      changed,
    ]);

    // Read again later, an entry already here keeps what it has.
    const again = await saveEntry(
      db,
      userId,
      { wikidataId: title, status: "complete", rating: 80 },
      new Date("2024-02-01T08:00:00Z"),
      {
        createdAt: new Date("2021-01-01T00:00:00Z"),
        completedAt: new Date("2021-01-02T00:00:00Z"),
      },
    );
    expect([again.createdAt, again.completedAt]).toEqual([added, firstDone]);

    // Done on a day nobody knows: a later change does not make one up.
    const undated = "Q990000000004";
    const input = { wikidataId: undated, status: "complete" } as const;
    expect(
      (await saveEntry(db, userId, input, changed, { completedAt: null })).completedAt,
    ).toBeNull();
    expect((await saveEntry(db, userId, { ...input, rating: 70 })).completedAt).toBeNull();
    await db.delete(entries).where(eq(entries.wikidataId, undated));

    // Moved to another status, it still knows when it was first complete.
    const next = await saveEntry(db, userId, { wikidataId: title, status: "next" }, changed);
    expect(next.completedAt).toEqual(firstDone);
    await db.delete(entries).where(eq(entries.wikidataId, title));
  });

  it("keeps the marks it knows, whatever the status is after", async () => {
    const done = await saveEntry(db, userId, {
      wikidataId: IN_CATALOG,
      status: "complete",
      marks: ["100%", "story", "speedrun" as never, "story"],
    });
    expect(done.marks).toEqual(["story", "100%"]);

    const again = await saveEntry(db, userId, {
      wikidataId: IN_CATALOG,
      status: "current",
      marks: ["story"],
    });
    expect(again.marks).toEqual(["story"]);
  });

  it("stores every mark there is", async () => {
    const all = await saveEntry(db, userId, {
      wikidataId: IN_CATALOG,
      status: "complete",
      marks: ENTRY_MARKS,
    });
    expect(all.marks).toEqual([...ENTRY_MARKS]);
  });

  it("loses nothing when a complete game goes to current, to archive and back", async () => {
    const title = "Q990000000006";
    const day = (n: number) => new Date(`2024-05-0${n}T12:00:00Z`);
    const today = "2024-05-02";
    const marks = ["story", "100%"] as const;
    const first = await saveEntry(
      db,
      userId,
      {
        wikidataId: title,
        status: "complete",
        marks,
        isFavorite: true,
        times: [{ done: true, startedOn: "2019-01-01", finishedOn: "2019-02-01", rating: 90 }],
      },
      day(1),
    );
    const path = ["current", "archive", "current", "complete"] as const;
    let entry = first;
    for (const status of path) {
      const times = timesAfterStatus(entry.times, entry.status, status, today);
      entry = await saveEntry(db, userId, { ...entry, status, times }, day(2));
    }
    const { updatedAt, loggedAt, ...kept } = first;
    expect(entry).toMatchObject(kept);
    await db.delete(entries).where(eq(entries.wikidataId, title));
  });

  it("adds a title from a list, and leaves alone one that is already there", async () => {
    const title = "Q990000000007";
    const add = (status: "next" | "current") => addEntry(db, userId, { wikidataId: title, status });
    expect(await add("current")).toMatchObject({ status: "current" });
    const kept = await saveEntry(db, userId, {
      wikidataId: title,
      status: "complete",
      marks: ["story"],
      rating: 88,
      isFavorite: true,
    });
    expect(await add("next")).toBeNull();
    expect(await getEntry(db, userId, title)).toEqual(kept);
    await db.delete(entries).where(eq(entries.wikidataId, title));
  });

  it("refuses a status or mark the app does not have", async () => {
    const row = { userId, wikidataId: IN_CATALOG };
    await expect(
      db.insert(entries).values({ ...row, status: "dropped" as never }),
    ).rejects.toThrow();
    await expect(
      db.insert(entries).values({ ...row, status: "complete", marks: ["speedrun" as never] }),
    ).rejects.toThrow();
  });

  it("keeps the times, the status and the rating in agreement", async () => {
    const save = (input: Omit<Parameters<typeof saveEntry>[2], "wikidataId">) =>
      saveEntry(db, userId, { wikidataId: IN_CATALOG, ...input });

    // Done says every time is; the title's rating is the newest one given.
    const twice = await save({
      status: "complete",
      rating: 10,
      times: [
        { done: true, rating: 60, finishedOn: "2019-01-01" },
        { done: false, rating: 80 },
      ],
    });
    expect(twice.rating).toBe(80);
    expect(twice.times.map((time) => time.done)).toEqual([true, true]);

    // Started again: still done once, so the first-done moment and the marks stay.
    const again = await save({
      status: "current",
      marks: ["story"],
      times: [...twice.times, { done: false }],
    });
    expect(again.completedAt).toEqual(twice.completedAt);
    expect(again.marks).toEqual(["story"]);
    expect(again.rating).toBe(80);

    // A title added as done has one time, which takes the rating given.
    expect((await save({ status: "complete", rating: 75 })).times).toEqual([
      { done: true, rating: 75 },
    ]);
    expect((await save({ status: "next" })).times).toEqual([]);
    await save({ status: "complete" });
  });

  it("keeps a note through every other change, and says when one was removed", async () => {
    const note = { text: "  Bring tissues. ", spoilers: true, isPublic: false };
    expect((await getEntry(db, userId, IN_CATALOG))?.note).toBeNull();
    expect(await saveNote(db, userId, IN_CATALOG, note)).toMatchObject({
      note: "Bring tissues.",
      noteSpoilers: true,
      notePublic: false,
    });
    const rated = await saveEntry(db, userId, {
      wikidataId: IN_CATALOG,
      status: "complete",
      rating: 5,
    });
    expect(rated.note).toBe("Bring tissues.");
    expect(await saveNote(db, userId, IN_CATALOG, { ...note, text: " ", isPublic: true })).toEqual(
      expect.objectContaining({ note: "", noteSpoilers: false, notePublic: false }),
    );
    expect(await saveNote(db, userId, "Q990000000009", note)).toBeNull();
  });

  it("keeps each user's library to themselves", async () => {
    await saveEntry(db, otherUserId, { wikidataId: IN_CATALOG, status: "next" });
    expect((await getEntry(db, userId, IN_CATALOG))?.status).toBe("complete");
    expect((await getEntry(db, otherUserId, IN_CATALOG))?.status).toBe("next");
    expect(await trackedStatuses(db, otherUserId)).toEqual({ [IN_CATALOG]: "next" });
  });

  it("stores an entry for a title the catalog lacks, but leaves it out of the library list", async () => {
    await saveEntry(db, userId, { wikidataId: NOT_IN_CATALOG, status: "next" });

    expect(await getEntry(db, userId, NOT_IN_CATALOG)).not.toBeNull();
    const listed = await listEntries(db, userId);
    expect(listed.map((row) => row.entry.wikidataId)).toEqual([IN_CATALOG]);
    expect(listed[0].work.title).toBe("Test Film");
  });

  it("changes the fingerprint on every change, and removes entries", async () => {
    const before = await libraryFingerprint(db, userId);
    expect(await removeEntry(db, userId, NOT_IN_CATALOG)).toBe(true);
    expect(await removeEntry(db, userId, NOT_IN_CATALOG)).toBe(false);
    expect(await libraryFingerprint(db, userId)).not.toBe(before);
    expect(await getEntry(db, userId, NOT_IN_CATALOG)).toBeNull();
  });

  it("knows what arrived on a series since its page was last opened", async () => {
    const series = "Q990000000005";
    await db
      .insert(works)
      .values({ wikidataId: series, title: "Long One", kind: "tv", type: "tv" });
    const season = (n: number) => ({
      wikidataId: `Q99000000010${n}`,
      seriesWikidataId: series,
      number: n,
      episodeCount: 8,
    });
    await db.insert(seasons).values(season(1));
    const news = async () => {
      const entry = await getEntry(db, userId, series);
      return newsOf(entry?.seen ?? null, (await knownNow(db, [series])).get(series));
    };
    await saveEntry(db, userId, { wikidataId: series, status: "current" });
    expect(await news()).toBeNull();

    await db.insert(seasons).values(season(2));
    expect(await news()).toBe("season");
    // A change to the entry is not a look at the title's page.
    await saveEntry(db, userId, { wikidataId: series, status: "complete" });
    expect(await news()).toBe("season");
    await markSeen(db, userId, series);
    expect(await news()).toBeNull();

    await db.update(seasons).set({ episodeCount: 9 }).where(eq(seasons.number, 2));
    expect(await news()).toBe("episodes");

    // A film is not followed.
    expect((await getEntry(db, userId, IN_CATALOG))?.seen ?? null).toBeNull();
    await db.delete(entries).where(eq(entries.wikidataId, series));
    await db.delete(seasons).where(eq(seasons.seriesWikidataId, series));
    await db.delete(works).where(eq(works.wikidataId, series));
  });

  it("gives the export every entry of one person, oldest first, in the catalog or not", async () => {
    await db.delete(entries).where(inArray(entries.userId, [userId, otherUserId]));
    await saveEntry(
      db,
      userId,
      { wikidataId: NOT_IN_CATALOG, status: "next" },
      new Date("2024-01-01T00:00:00Z"),
    );
    await saveEntry(
      db,
      userId,
      { wikidataId: IN_CATALOG, status: "complete", rating: 80 },
      new Date("2024-02-01T00:00:00Z"),
    );
    await saveEntry(db, otherUserId, { wikidataId: IN_CATALOG, status: "current" });

    const rows = await allEntries(db, userId);
    expect(rows.map((row) => [row.entry.wikidataId, row.work?.title ?? null])).toEqual([
      [NOT_IN_CATALOG, null],
      [IN_CATALOG, "Test Film"],
    ]);
  });
});
