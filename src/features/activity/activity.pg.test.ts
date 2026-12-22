import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { activityDays, users } from "~/db/schema";
import { mergeUsers, signInWithIdentity } from "~/features/auth/auth.store";
import { activeDays, addActivity } from "./activity.data";

const db = getDb();
const made: string[] = [];
const person = async (handle: string) => {
  const { userId } = await signInWithIdentity(db, {
    provider: "google",
    subject: `activity-test-${handle}-${crypto.randomUUID()}`,
    handle,
  });
  made.push(userId);
  return userId;
};
afterAll(() => db.delete(users).where(inArray(users.id, made)));

describe("active days", () => {
  it("count a person's changes by day, and nobody else's", async () => {
    const [ann, bob] = [await person("ann"), await person("bob")];
    for (const day of ["2026-03-02", "2026-03-01", "2026-03-02"]) await addActivity(db, ann, day);
    await addActivity(db, bob, "2026-03-05");
    expect(await activeDays(db, ann)).toEqual([
      ["2026-03-01", 1],
      ["2026-03-02", 2],
    ]);
  });

  it("add up when two accounts become one, and go with the account", async () => {
    const [from, into] = [await person("from"), await person("into")];
    await addActivity(db, from, "2026-03-01");
    await addActivity(db, from, "2026-03-02");
    await addActivity(db, into, "2026-03-02");
    await mergeUsers(db, from, into);
    expect(await activeDays(db, into)).toEqual([
      ["2026-03-01", 1],
      ["2026-03-02", 2],
    ]);
    await db.delete(users).where(eq(users.id, into));
    expect(await db.select().from(activityDays).where(eq(activityDays.userId, into))).toEqual([]);
  });
});
