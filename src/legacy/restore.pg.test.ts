import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, userIdentities, users, wikidataRedirects } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
import { restore } from "./restore";

// Made-up accounts and titles, so real rows in the database are left alone.
const OLD_A = "legacy-test-user-a";
const OLD_B = "legacy-test-user-b";
const SUBJECT_A = "legacy-test-github-1";
const SUBJECT_B = "did:plc:legacytest2";
const [FILM, MERGED_FROM, MERGED_TO, ABSENT] = [
  "Q990000000501",
  "Q990000000502",
  "Q990000000503",
  "Q990000000504",
];

const user = (id: string, method: string, subject: string) => ({
  id,
  handle: `${id}.test`,
  auth_method: method,
  did: method === "atproto" ? subject : null,
  google_id: null,
  github_id: method === "github" ? subject : null,
  email: null,
  avatar_url: null,
  created_at: "2025-03-01 10:00:00",
});
const entry = (userId: string, wikidataId: string, status = "completed") => ({
  user_id: userId,
  media_wikidata_id: wikidataId,
  status,
  rating: "70",
  is_favorite: "f",
  replay_count: "0",
  watched_at: null,
  watched_episodes: null,
  episode_progress: null,
  completed_at: null,
  synced_at: null,
  created_at: "2025-03-01 10:00:00",
  updated_at: "2025-03-01 10:00:00",
});
const dump = () => ({
  users: [user(OLD_A, "github", SUBJECT_A), user(OLD_B, "atproto", SUBJECT_B), { id: "broken" }],
  catalog_entries: [
    entry(OLD_A, FILM),
    entry(OLD_A, MERGED_FROM, "planned"),
    entry(OLD_B, FILM, "dropped"),
    entry(OLD_B, ABSENT),
    // The old catalog's stand-in for a series: moved by hand to the series itself.
    entry(OLD_B, "Q2277401", "in_progress"),
    entry("nobody", FILM),
    entry(OLD_A, FILM, "not a status"),
  ],
  subscriptions: [],
});

const cleanup = async () => {
  const db = getDb();
  const owners = await db
    .select({ id: userIdentities.userId })
    .from(userIdentities)
    .where(inArray(userIdentities.subject, [SUBJECT_A, SUBJECT_B]));
  const ids = [OLD_A, OLD_B, ...owners.map((row) => row.id)];
  await db.delete(users).where(inArray(users.id, ids));
  await db.delete(wikidataRedirects).where(eq(wikidataRedirects.fromId, MERGED_FROM));
};
const libraryOf = async (userId: string) =>
  (await getDb().select().from(entries).where(eq(entries.userId, userId)))
    .map((row) => `${row.wikidataId} ${row.status}`)
    .sort();

describe("restoring the old accounts", () => {
  beforeAll(async () => {
    await cleanup();
    await getDb().insert(wikidataRedirects).values({ fromId: MERGED_FROM, toId: MERGED_TO });
  });
  afterAll(cleanup);

  const expected = {
    usersInBackup: 3,
    usersCreated: 2,
    usersAlreadyHere: 0,
    usersSkipped: 1,
    entriesInBackup: 7,
    entriesRestored: 5,
    entriesAlreadyHere: 0,
    entriesSkipped: 2,
    entriesMoved: 2,
  };

  it("a dry run reports the real numbers and writes nothing", async () => {
    expect(await restore(getDb(), dump(), false)).toMatchObject(expected);
    expect(
      await getDb()
        .select()
        .from(users)
        .where(inArray(users.id, [OLD_A, OLD_B])),
    ).toEqual([]);
  });

  it("creates each account with its sign-in id and its library, following merges", async () => {
    expect(await restore(getDb(), dump(), true)).toMatchObject(expected);
    expect(await libraryOf(OLD_A)).toEqual([`${FILM} completed`, `${MERGED_TO} planned`]);
    expect(await libraryOf(OLD_B)).toEqual([
      "Q21232458 in_progress",
      `${FILM} dropped`,
      `${ABSENT} completed`,
    ]);
    // Signing in with the same provider id lands on the old account.
    const signedIn = await signInWithIdentity(getDb(), {
      provider: "github",
      subject: SUBJECT_A,
      handle: "renamed",
    });
    expect(signedIn).toMatchObject({ userId: OLD_A, isNew: false });
  });

  it("run again, changes nothing", async () => {
    expect(await restore(getDb(), dump(), true)).toMatchObject({
      usersCreated: 0,
      usersAlreadyHere: 2,
      entriesRestored: 0,
      entriesAlreadyHere: 5,
    });
  });

  it("adds old entries to someone who signed in first, without touching theirs", async () => {
    await cleanup();
    await getDb().insert(wikidataRedirects).values({ fromId: MERGED_FROM, toId: MERGED_TO });
    const { userId } = await signInWithIdentity(getDb(), {
      provider: "github",
      subject: SUBJECT_A,
      handle: "early",
    });
    await saveEntry(getDb(), userId, { wikidataId: FILM, status: "in_progress" });
    expect(await restore(getDb(), dump(), true)).toMatchObject({
      usersCreated: 1,
      usersAlreadyHere: 1,
      entriesRestored: 4,
      entriesAlreadyHere: 1,
    });
    expect(await libraryOf(userId)).toEqual([`${FILM} in_progress`, `${MERGED_TO} planned`]);
  });

  it("refuses a backup with subscriptions rather than lose them", async () => {
    await expect(
      restore(getDb(), { ...dump(), subscriptions: [{ id: "s1" }] }, false),
    ).rejects.toThrow(/subscriptions/);
  });
});
