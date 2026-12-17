import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, users, works } from "~/db/schema";
import { deleteUser, signInWithIdentity } from "~/features/auth/auth.store";
import { sharedCard, startSharing, stopSharing } from "./share.data";

const db = getDb();
const created: string[] = [];
const tag = crypto.randomUUID().slice(0, 8);

async function person(handle: string) {
  const { userId } = await signInWithIdentity(db, {
    provider: "github",
    subject: `test-share-${crypto.randomUUID()}`,
    handle,
  });
  created.push(userId);
  return userId;
}

afterAll(async () => {
  if (created.length) await db.delete(users).where(inArray(users.id, created));
  await db.delete(works).where(inArray(works.wikidataId, [`Q-${tag}-1`, `Q-${tag}-2`]));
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

  it("counts what the profile counts: entries whose title is in the catalog", async () => {
    const id = await person(`counts-${tag}`);
    await db.insert(works).values([
      { wikidataId: `Q-${tag}-1`, kind: "movie", title: "One" },
      { wikidataId: `Q-${tag}-2`, kind: "movie", title: "Two" },
    ]);
    await db.insert(entries).values([
      {
        userId: id,
        wikidataId: `Q-${tag}-1`,
        status: "done",
        rating: 80,
        completedAt: new Date("2026-03-01"),
      },
      {
        userId: id,
        wikidataId: `Q-${tag}-2`,
        status: "done",
        rating: 61,
        completedAt: new Date("2025-03-01"),
      },
      { userId: id, wikidataId: `Q-${tag}-gone`, status: "planned" },
    ]);
    const name = await startSharing(db, id);
    expect(await sharedCard(db, name, new Date("2026-06-01"))).toMatchObject({
      titles: 2,
      done: 2,
      average: 71,
      thisYear: 1,
      year: 2026,
    });
  });

  it("goes with the account", async () => {
    const id = await person(`leaving-${tag}`);
    const name = await startSharing(db, id);
    await deleteUser(db, id);
    expect(await sharedCard(db, name)).toBeNull();
    expect(await db.select().from(users).where(eq(users.id, id))).toEqual([]);
  });
});
