import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, sessions, userIdentities, users } from "~/db/schema";
import {
  connectIdentity,
  createSession,
  deleteSession,
  deleteUser,
  deleteUserSessions,
  disconnectIdentity,
  hashToken,
  issueMergeTicket,
  listIdentities,
  mergeUsers,
  otherAccount,
  readMergeTicket,
  readSession,
  signInWithIdentity,
} from "./auth.store";

const db = getDb();
const created: string[] = [];
const subject = (name: string) => `test-${name}-${crypto.randomUUID()}`;

async function signIn(profile: Parameters<typeof signInWithIdentity>[1]) {
  const result = await signInWithIdentity(db, profile);
  created.push(result.userId);
  return result;
}

afterAll(async () => {
  if (created.length) await db.delete(users).where(inArray(users.id, created));
});

describe("signInWithIdentity", () => {
  it("creates a user on first sign-in and finds the same one afterward", async () => {
    const profile = { provider: "google" as const, subject: subject("g"), handle: "ann" };
    const first = await signIn(profile);
    const again = await signIn({ ...profile, handle: "ann-renamed" });

    expect(first.isNew).toBe(true);
    expect(again).toEqual({ userId: first.userId, identityId: first.identityId, isNew: false });
    const [user] = await db.select().from(users).where(eq(users.id, first.userId));
    expect(user.handle).toBe("ann-renamed");
  });

  it("never joins two providers because their email is the same", async () => {
    const email = `${subject("mail")}@example.com`;
    const google = await signIn({ provider: "google", subject: subject("g"), handle: "a", email });
    const github = await signIn({ provider: "github", subject: subject("h"), handle: "a", email });

    expect(github.isNew).toBe(true);
    expect(github.userId).not.toBe(google.userId);
  });

  it("keeps the same subject under different providers apart", async () => {
    const same = subject("shared");
    const google = await signIn({ provider: "google", subject: same, handle: "a" });
    const github = await signIn({ provider: "github", subject: same, handle: "a" });
    expect(github.userId).not.toBe(google.userId);
  });
});

describe("sessions", () => {
  it("resolves a token to its user, and stores only the token's hash", async () => {
    const did = `did:plc:${subject("did")}`;
    const account = await signIn({ provider: "atproto", subject: did, handle: "ann.test" });
    const token = await createSession(db, account);

    expect(await readSession(db, token)).toEqual({
      userId: account.userId,
      identityId: account.identityId,
      handle: "ann.test",
      authMethod: "atproto",
      did,
      // Someone new has not been through the welcome.
      welcomed: false,
    });
    const rows = await db.select().from(sessions).where(eq(sessions.userId, account.userId));
    expect(rows.map((r) => r.id)).toEqual([await hashToken(token)]);
    expect(rows[0].id).not.toContain(token);
  });

  it("gives Google and GitHub sessions no DID", async () => {
    const account = await signIn({ provider: "github", subject: subject("h"), handle: "octo" });
    const session = await readSession(db, await createSession(db, account));
    expect(session?.authMethod).toBe("github");
    expect(session?.did).toBeUndefined();
  });

  it("rejects unknown, signed-out and expired tokens", async () => {
    const account = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const token = await createSession(db, account);
    const expired = await createSession(db, account);
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(sessions.id, await hashToken(expired)));

    expect(await readSession(db, "not-a-token")).toBeNull();
    expect(await readSession(db, expired)).toBeNull();
    await deleteSession(db, token);
    expect(await readSession(db, token)).toBeNull();
  });

  it("signs out everywhere, and deleting the user removes identities and sessions", async () => {
    const account = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const one = await createSession(db, account);
    const two = await createSession(db, account);

    await deleteUserSessions(db, account.userId);
    expect(await readSession(db, one)).toBeNull();
    expect(await readSession(db, two)).toBeNull();

    const three = await createSession(db, account);
    await db.delete(users).where(eq(users.id, account.userId));
    expect(await readSession(db, three)).toBeNull();
    expect(
      await db.select().from(userIdentities).where(eq(userIdentities.userId, account.userId)),
    ).toEqual([]);
  });

  it("extends a session that is still in use", async () => {
    const account = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const token = await createSession(db, account);
    const id = await hashToken(token);
    const soon = new Date(Date.now() + 60_000);
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(Date.now() - 2 * 60 * 60 * 1000), expiresAt: soon })
      .where(eq(sessions.id, id));

    await readSession(db, token);
    const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
    expect(row.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
  });
});

describe("several sign-ins on one account", () => {
  const entry = (userId: string, wikidataId: string, rating: number, updatedAt: string) =>
    db.insert(entries).values({
      userId,
      wikidataId,
      status: "complete",
      rating,
      syncedAt: new Date(),
      updatedAt: new Date(updatedAt),
    });
  const library = async (userId: string) =>
    Object.fromEntries(
      (await db.select().from(entries).where(eq(entries.userId, userId))).map((e) => [
        e.wikidataId,
        e.rating,
      ]),
    );

  it("adds a new sign-in to the account, and sign-in then finds that account", async () => {
    const account = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const github = { provider: "github" as const, subject: subject("h"), handle: "octo" };

    expect(await connectIdentity(db, account.userId, github)).toEqual({ outcome: "connected" });
    expect(await connectIdentity(db, account.userId, github)).toEqual({ outcome: "already" });
    expect((await signInWithIdentity(db, github)).userId).toBe(account.userId);
    expect((await listIdentities(db, account.userId)).map((s) => s.provider).sort()).toEqual([
      "github",
      "google",
    ]);
  });

  it("leaves a sign-in that has its own account alone, and says whose it is", async () => {
    const mine = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const theirs = { provider: "github" as const, subject: subject("h"), handle: "octo" };
    const other = await signIn(theirs);
    await entry(other.userId, "Q1", 80, "2026-01-01");

    const result = await connectIdentity(db, mine.userId, theirs);
    expect(result).toEqual({ outcome: "taken", identityId: other.identityId });
    expect((await signInWithIdentity(db, theirs)).userId).toBe(other.userId);
    expect(await otherAccount(db, other.identityId, mine.userId)).toEqual({
      userId: other.userId,
      provider: "github",
      handle: "octo",
      entries: 1,
    });
    expect(await otherAccount(db, mine.identityId, mine.userId)).toBeNull();
  });

  it("merges two accounts: sign-ins and library move, the newer entry of a pair is kept", async () => {
    const into = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const githubProfile = { provider: "github" as const, subject: subject("h"), handle: "octo" };
    const from = await signIn(githubProfile);
    await createSession(db, from);
    await entry(into.userId, "Q-mine", 10, "2026-01-01");
    await entry(into.userId, "Q-newer-here", 20, "2026-03-01");
    await entry(into.userId, "Q-newer-there", 30, "2026-01-01");
    await entry(from.userId, "Q-theirs", 40, "2026-01-01");
    await entry(from.userId, "Q-newer-here", 50, "2026-02-01");
    await entry(from.userId, "Q-newer-there", 60, "2026-02-01");

    expect(await mergeUsers(db, from.userId, into.userId)).toEqual({
      moved: 2,
      replaced: 1,
      dropped: 1,
    });
    expect(await library(into.userId)).toEqual({
      "Q-mine": 10,
      "Q-newer-here": 20,
      "Q-newer-there": 60,
      "Q-theirs": 40,
    });
    // Moved entries have to be written to the surviving account's data server again.
    const moved = await db.select().from(entries).where(eq(entries.wikidataId, "Q-theirs"));
    expect(moved.filter((e) => e.userId === into.userId)[0].syncedAt).toBeNull();

    expect(await db.select().from(users).where(eq(users.id, from.userId))).toEqual([]);
    expect(await db.select().from(sessions).where(eq(sessions.userId, from.userId))).toEqual([]);
    expect((await signInWithIdentity(db, githubProfile)).userId).toBe(into.userId);
    await expect(mergeUsers(db, into.userId, into.userId)).rejects.toThrow();
  });
});

describe("merge tickets", () => {
  const now = 1_800_000_000_000;

  it("vouches for one sign-in, for the user it was issued to, for ten minutes", async () => {
    const ticket = await issueMergeTicket("secret", "user-a", "identity-1", now);
    expect(await readMergeTicket("secret", ticket, "user-a", now + 9 * 60_000)).toBe("identity-1");
    expect(await readMergeTicket("secret", ticket, "user-a", now + 11 * 60_000)).toBeNull();
    expect(await readMergeTicket("secret", ticket, "user-b", now)).toBeNull();
    expect(await readMergeTicket("other secret", ticket, "user-a", now)).toBeNull();
    expect(await readMergeTicket("secret", null, "user-a", now)).toBeNull();
  });

  it("refuses a ticket whose sign-in or expiry was edited", async () => {
    const [user, , expires, mac] = (
      await issueMergeTicket("secret", "user-a", "identity-1", now)
    ).split(".");
    const edited = [user, "identity-2", expires, mac].join(".");
    const extended = [user, "identity-1", String(Number(expires) + 60_000), mac].join(".");
    expect(await readMergeTicket("secret", edited, "user-a", now)).toBeNull();
    expect(await readMergeTicket("secret", extended, "user-a", now)).toBeNull();
  });
});

describe("disconnecting a sign-in", () => {
  it("removes it and its sessions, but never the one in use or someone else's", async () => {
    const account = await signIn({ provider: "google", subject: subject("g"), handle: "ann" });
    const github = { provider: "github" as const, subject: subject("h"), handle: "octo" };
    await connectIdentity(db, account.userId, github);
    const viaGithub = await signInWithIdentity(db, github);
    const githubToken = await createSession(db, viaGithub);
    const stranger = await signIn({ provider: "google", subject: subject("s"), handle: "sam" });

    expect(await disconnectIdentity(db, account, account.identityId)).toBeNull();
    expect(await disconnectIdentity(db, account, stranger.identityId)).toBeNull();
    expect(await disconnectIdentity(db, account, viaGithub.identityId)).toEqual({
      provider: "github",
      subject: github.subject,
    });

    expect(await readSession(db, githubToken)).toBeNull();
    expect((await listIdentities(db, account.userId)).map((s) => s.provider)).toEqual(["google"]);
    expect((await listIdentities(db, stranger.userId)).length).toBe(1);
    // The sign-in is free again: used now, it starts an account of its own.
    const fresh = await signIn(github);
    expect(fresh.isNew).toBe(true);
  });
});

describe("deleting an account", () => {
  it("removes its sign-ins, sessions and entries, and nobody else's", async () => {
    const did = `did:plc:${subject("d")}`;
    const account = await signIn({ provider: "atproto", subject: did, handle: "ann.test" });
    const github = { provider: "github" as const, subject: subject("h"), handle: "octo" };
    await connectIdentity(db, account.userId, github);
    const token = await createSession(db, account);
    await db.insert(entries).values([
      { userId: account.userId, wikidataId: "Q-one", status: "complete" },
      { userId: account.userId, wikidataId: "Q-two", status: "next" },
    ]);
    const stranger = await signIn({ provider: "google", subject: subject("s"), handle: "sam" });
    const strangerToken = await createSession(db, stranger);
    await db
      .insert(entries)
      .values({ userId: stranger.userId, wikidataId: "Q-one", status: "complete" });

    expect(await deleteUser(db, account.userId)).toEqual({ entries: 2, signIns: 2, dids: [did] });

    expect(await db.select().from(users).where(eq(users.id, account.userId))).toEqual([]);
    expect(await listIdentities(db, account.userId)).toEqual([]);
    expect(await db.select().from(entries).where(eq(entries.userId, account.userId))).toEqual([]);
    expect(await readSession(db, token)).toBeNull();
    // Deleted twice, there is nothing left to delete.
    expect(await deleteUser(db, account.userId)).toBeNull();

    expect((await readSession(db, strangerToken))?.userId).toBe(stranger.userId);
    expect(
      (await db.select().from(entries).where(eq(entries.userId, stranger.userId))).length,
    ).toBe(1);
    // The sign-ins are free again: used now, each starts an account of its own.
    expect((await signIn(github)).isNew).toBe(true);
  });
});
