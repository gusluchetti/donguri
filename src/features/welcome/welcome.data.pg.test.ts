import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { users, works } from "~/db/schema";
import { deleteUser, signInWithIdentity } from "~/features/auth/auth.store";
import { getEntry } from "~/features/entries/entries.data";
import { doneIn } from "~/features/entries/entries.stats";
import { addPick, endWelcome } from "./welcome.data";

const db = getDb();
const OLD = "Q990001";
let me: string;

beforeEach(async () => {
  const profile = { provider: "github", subject: crypto.randomUUID(), handle: "new" } as const;
  me = (await signInWithIdentity(db, profile)).userId;
  await db.insert(works).values({ wikidataId: OLD, kind: "movie", type: "movie", title: "Old" });
});

afterEach(async () => {
  await deleteUser(db, me);
  await db.delete(works).where(eq(works.wikidataId, OLD));
});

describe("a title picked in the welcome", () => {
  it("is done and finished, on a day nobody knows, so in no year", async () => {
    await addPick(db, me, OLD);
    const entry = await getEntry(db, me, OLD);
    expect(entry).toMatchObject({
      status: "done",
      marks: ["finished"],
      completedAt: null,
      loggedAt: null,
    });
    expect(entry && doneIn([entry], new Date().getUTCFullYear())).toEqual([]);
  });

  it("is left alone when it is in the catalog already, and must be a title", async () => {
    await addPick(db, me, OLD);
    expect(await addPick(db, me, OLD)).toBeNull();
    expect(await addPick(db, me, "Q404")).toBeNull();
  });
});

it("ends the welcome once, and keeps when that was", async () => {
  const read = async () =>
    (await db.select({ at: users.welcomedAt }).from(users).where(eq(users.id, me)))[0].at;
  await endWelcome(db, me);
  const first = await read();
  await endWelcome(db, me);
  expect(first).not.toBeNull();
  expect(await read()).toEqual(first);
});
