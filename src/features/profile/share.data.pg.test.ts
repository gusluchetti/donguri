import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, users, works } from "~/db/schema";
import { connectIdentity, deleteUser, signInWithIdentity } from "~/features/auth/auth.store";
import {
  sharedCard,
  sharedYear,
  startSharing,
  startSharingYear,
  stopSharing,
  stopSharingYear,
} from "./share.data";

const db = getDb();
const created: string[] = [];
const tag = crypto.randomUUID().slice(0, 8);

async function person(handle: string, provider: "github" | "google" | "atproto" = "github") {
  const { userId } = await signInWithIdentity(db, {
    provider,
    subject: `test-share-${crypto.randomUUID()}`,
    handle,
  });
  created.push(userId);
  return userId;
}

afterAll(async () => {
  if (created.length) await db.delete(users).where(inArray(users.id, created));
  await db.delete(works).where(
    inArray(
      works.wikidataId,
      [1, 2, 3].map((n) => `Q-${tag}-${n}`),
    ),
  );
});

describe("sharing a card", () => {
  it("shows nothing of a person who has not shared", async () => {
    await person(`quiet-${tag}`);
    expect(await sharedCard(db, `quiet-${tag}`)).toBeNull();
  });

  it("is public under the handle while shared, and gone when stopped", async () => {
    const id = await person(`Ann_${tag}.bsky.social`);
    const name = await startSharing(db, id);
    expect(name).toBe(`ann-${tag}`);
    expect(await startSharing(db, id)).toBe(name);
    expect(await sharedCard(db, name)).toMatchObject({ name, handle: `Ann_${tag}.bsky.social` });

    await stopSharing(db, id);
    expect(await sharedCard(db, name)).toBeNull();
  });

  it("numbers a name someone else has", async () => {
    const [first, second] = [await person(`twin-${tag}`), await person(`twin-${tag}`)];
    expect(await startSharing(db, first)).toBe(`twin-${tag}`);
    expect(await startSharing(db, second)).toBe(`twin-${tag}-2`);
    expect((await sharedCard(db, `twin-${tag}-2`))?.handle).toBe(`twin-${tag}`);
  });

  it("never shows a Google handle, in the card or in its address", async () => {
    const id = await person(`ann.private-${tag}`, "google");
    const name = await startSharing(db, id);
    expect(name).toMatch(/^[a-z0-9]{8}$/);
    expect((await sharedCard(db, name))?.handle).toBeNull();

    // With GitHub connected too, the GitHub handle shows, whichever was used last.
    await connectIdentity(db, id, {
      provider: "github",
      subject: `test-share-${crypto.randomUUID()}`,
      handle: `ann-hub-${tag}`,
    });
    expect((await sharedCard(db, name))?.handle).toBe(`ann-hub-${tag}`);
  });

  it("counts what the profile counts: entries whose title is in the catalog", async () => {
    const id = await person(`counts-${tag}`);
    await db.insert(works).values([
      {
        wikidataId: `Q-${tag}-1`,
        kind: "movie",
        type: "movie",
        title: "One",
        genres: ["drama", "comedy"],
      },
      {
        wikidataId: `Q-${tag}-2`,
        kind: "tv",
        type: "anime",
        title: "Two",
        genres: ["drama"],
      },
    ]);
    await db.insert(entries).values([
      {
        userId: id,
        wikidataId: `Q-${tag}-1`,
        status: "done",
        rating: 80,
        times: [{ done: true }],
        completedAt: new Date("2026-03-01"),
      },
      {
        userId: id,
        wikidataId: `Q-${tag}-2`,
        status: "done",
        rating: 61,
        times: [{ done: true }],
        completedAt: new Date("2025-03-01"),
      },
      {
        userId: id,
        wikidataId: `Q-${tag}-gone`,
        status: "done",
        times: [{ done: true }],
        completedAt: new Date("2026-05-01"),
      },
    ]);
    const name = await startSharing(db, id);
    const card = await sharedCard(db, name, new Date("2026-06-01"));
    expect(card).toMatchObject({
      topGenre: "Drama",
      latest: "One",
      thisYear: 1,
      year: 2026,
      types: { movie: 1, anime: 1 },
    });
    expect([card?.ratings[80], card?.ratings[61], card?.ratings[70]]).toEqual([1, 1, 0]);
  });

  it("shows a year only while that year is shared, and never a note", async () => {
    const id = await person(`years-${tag}`);
    await db.insert(works).values({
      wikidataId: `Q-${tag}-3`,
      kind: "movie",
      type: "movie",
      title: "Three",
      genres: ["drama"],
    });
    await db.insert(entries).values({
      userId: id,
      wikidataId: `Q-${tag}-3`,
      status: "done",
      rating: 90,
      note: "for my eyes",
      times: [{ done: true, finishedOn: "2026-03-01", rating: 90 }],
      completedAt: new Date("2026-03-01"),
    });
    const now = new Date("2026-12-27");
    const name = await startSharing(db, id);
    expect(await sharedYear(db, name, 2026, now)).toBeNull();

    expect(await startSharingYear(db, id, 2026)).toBe(name);
    await startSharingYear(db, id, 2026);
    const year = await sharedYear(db, name, 2026, now);
    expect(year).toMatchObject({ name, year: 2026, done: 1 });
    expect(year?.best).toEqual([
      {
        wikidataId: `Q-${tag}-3`,
        title: "Three",
        type: "movie",
        year: null,
        genre: "drama",
        posterUrl: null,
        rating: 90,
      },
    ]);
    expect(JSON.stringify(year)).not.toContain("for my eyes");
    expect(await sharedYear(db, name, 2025, now)).toBeNull();

    // Stopping the year leaves the card; stopping the card takes every year with it.
    await stopSharingYear(db, id, 2026);
    expect(await sharedYear(db, name, 2026, now)).toBeNull();
    expect(await sharedCard(db, name)).not.toBeNull();
    await startSharingYear(db, id, 2026);
    await stopSharing(db, id);
    expect(await sharedYear(db, name, 2026, now)).toBeNull();
    await startSharing(db, id);
    expect(await sharedYear(db, name, 2026, now)).toBeNull();
  });

  it("goes with the account", async () => {
    const id = await person(`leaving-${tag}`);
    const name = await startSharing(db, id);
    await deleteUser(db, id);
    expect(await sharedCard(db, name)).toBeNull();
    expect(await db.select().from(users).where(eq(users.id, id))).toEqual([]);
  });
});
