import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { sessions, userIdentities, users } from "~/db/schema";
import {
  createSession,
  deleteSession,
  deleteUserSessions,
  hashToken,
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
  it("creates a user on first sign-in and finds the same one afterwards", async () => {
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
      handle: "ann.test",
      authMethod: "atproto",
      did,
      tier: null,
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
