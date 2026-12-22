/**
 * Accounts and sessions in the database. No cookies or request state here, so this is
 * testable on its own; auth.session.ts is the thin cookie layer on top.
 */
import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import {
  creemPurchases,
  entries,
  type IdentityProvider,
  sessions,
  userIdentities,
  users,
} from "~/db/schema";

type Db = ReturnType<typeof getDb>;

export type SessionData = {
  userId: string;
  /** The sign-in this session was started with. */
  identityId: string;
  handle: string;
  authMethod: IdentityProvider;
  did?: string;
  /** They have finished or skipped the welcome; until then the home page sends them to it. */
  welcomed: boolean;
};

export interface IdentityProfile {
  provider: IdentityProvider;
  /** The provider's stable id for the account: DID, Google `sub`, GitHub user id. */
  subject: string;
  handle: string;
  email?: string | null;
  avatarUrl?: string | null;
}

export const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** `last_seen_at` and the expiry are pushed forward at most this often. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Find the user behind a sign-in, creating one on first sight. Matching is by
 * (provider, subject) only: the same email arriving through another provider is a
 * different account until the user links them while signed in.
 */
export async function signInWithIdentity(
  db: Db,
  profile: IdentityProfile,
): Promise<{ userId: string; identityId: string; isNew: boolean }> {
  const seen = {
    handle: profile.handle,
    email: profile.email ?? null,
    avatarUrl: profile.avatarUrl ?? null,
    lastLoginAt: new Date(),
  };
  const [existing] = await db
    .select({ id: userIdentities.id, userId: userIdentities.userId })
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.provider, profile.provider),
        eq(userIdentities.subject, profile.subject),
      ),
    )
    .limit(1);

  if (existing) {
    await db.update(userIdentities).set(seen).where(eq(userIdentities.id, existing.id));
    await db
      .update(users)
      .set({ handle: profile.handle, avatarUrl: seen.avatarUrl })
      .where(eq(users.id, existing.userId));
    return { userId: existing.userId, identityId: existing.id, isNew: false };
  }

  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({
        handle: profile.handle,
        avatarUrl: seen.avatarUrl,
        authMethod: profile.provider,
      })
      .returning({ id: users.id });
    const [identity] = await tx
      .insert(userIdentities)
      .values({ userId: user.id, provider: profile.provider, subject: profile.subject, ...seen })
      .returning({ id: userIdentities.id });
    return { userId: user.id, identityId: identity.id, isNew: true };
  });
}

/** Start a session and return the token to put in the cookie. Only its hash is stored. */
export async function createSession(
  db: Db,
  { userId, identityId }: { userId: string; identityId: string },
): Promise<string> {
  const token = newToken();
  await db.insert(sessions).values({
    id: await hashToken(token),
    userId,
    identityId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS),
  });
  // Opportunistic clean-up; sign-ins are rare enough that this costs nothing.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  return token;
}

/** The signed-in user for a cookie token, or null if the session is gone or expired. */
export async function readSession(db: Db, token: string): Promise<SessionData | null> {
  const id = await hashToken(token);
  const [row] = await db
    .select({
      userId: sessions.userId,
      identityId: sessions.identityId,
      lastSeenAt: sessions.lastSeenAt,
      provider: userIdentities.provider,
      subject: userIdentities.subject,
      identityHandle: userIdentities.handle,
      userHandle: users.handle,
      welcomedAt: users.welcomedAt,
    })
    .from(sessions)
    .innerJoin(userIdentities, eq(userIdentities.id, sessions.identityId))
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  if (Date.now() - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS) })
      .where(eq(sessions.id, id));
  }

  return {
    userId: row.userId,
    identityId: row.identityId,
    handle: row.identityHandle ?? row.userHandle,
    authMethod: row.provider,
    did: row.provider === "atproto" ? row.subject : undefined,
    welcomed: row.welcomedAt !== null,
  };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, await hashToken(token)));
}

/** Sign a user out everywhere. */
export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

// ── Several sign-ins on one account ─────────────────────────────────────────

export interface ConnectedSignIn {
  id: string;
  provider: IdentityProvider;
  handle: string | null;
  lastLoginAt: Date;
}

/** Every way this user can sign in, most recently used first. */
export function listIdentities(db: Db, userId: string): Promise<ConnectedSignIn[]> {
  return db
    .select({
      id: userIdentities.id,
      provider: userIdentities.provider,
      handle: userIdentities.handle,
      lastLoginAt: userIdentities.lastLoginAt,
    })
    .from(userIdentities)
    .where(eq(userIdentities.userId, userId))
    .orderBy(desc(userIdentities.lastLoginAt));
}

export type ConnectResult =
  /** The sign-in is now (or already was) one of this user's. */
  | { outcome: "connected" | "already" }
  /** It is another account's sign-in: nothing changed; merging is the user's call. */
  | { outcome: "taken"; identityId: string };

/**
 * Add a sign-in to the account of a user who is signed in and has just proven they control
 * it. Unlike signInWithIdentity this never creates an account.
 */
export async function connectIdentity(
  db: Db,
  userId: string,
  profile: IdentityProfile,
): Promise<ConnectResult> {
  const seen = {
    handle: profile.handle,
    email: profile.email ?? null,
    avatarUrl: profile.avatarUrl ?? null,
  };
  const [existing] = await db
    .select({ id: userIdentities.id, userId: userIdentities.userId })
    .from(userIdentities)
    .where(
      and(
        eq(userIdentities.provider, profile.provider),
        eq(userIdentities.subject, profile.subject),
      ),
    )
    .limit(1);
  if (existing && existing.userId !== userId) return { outcome: "taken", identityId: existing.id };
  if (existing) {
    await db.update(userIdentities).set(seen).where(eq(userIdentities.id, existing.id));
    return { outcome: "already" };
  }
  await db
    .insert(userIdentities)
    .values({ userId, provider: profile.provider, subject: profile.subject, ...seen });
  return { outcome: "connected" };
}

/**
 * Remove one of a user's sign-ins, and with it the sessions started through it. The one
 * the request itself is signed in with stays, so an account always keeps a way in.
 * Returns the removed sign-in, or null if there was nothing of theirs to remove.
 */
export async function disconnectIdentity(
  db: Db,
  session: Pick<SessionData, "userId" | "identityId">,
  identityId: string,
): Promise<{ provider: IdentityProvider; subject: string } | null> {
  if (identityId === session.identityId) return null;
  const [removed] = await db
    .delete(userIdentities)
    .where(and(eq(userIdentities.id, identityId), eq(userIdentities.userId, session.userId)))
    .returning({ provider: userIdentities.provider, subject: userIdentities.subject });
  return removed ?? null;
}

/**
 * Delete an account. Its sign-ins, sessions and entries go with the row, through their foreign
 * keys. Returns what went, with the AT Protocol accounts donguri still holds access to, or
 * null if there was no such account.
 */
export async function deleteUser(
  db: Db,
  userId: string,
): Promise<{ entries: number; signIns: number; dids: string[] } | null> {
  return db.transaction(async (tx) => {
    const signIns = await tx
      .select({ provider: userIdentities.provider, subject: userIdentities.subject })
      .from(userIdentities)
      .where(eq(userIdentities.userId, userId));
    const [{ n }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(entries)
      .where(eq(entries.userId, userId));
    const gone = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id });
    if (!gone.length) return null;
    return {
      entries: n,
      signIns: signIns.length,
      dids: signIns.filter((s) => s.provider === "atproto").map((s) => s.subject),
    };
  });
}

/** The account a sign-in belongs to, as shown before a merge. Null if it is gone or `userId`'s own. */
export async function otherAccount(
  db: Db,
  identityId: string,
  userId: string,
): Promise<{
  userId: string;
  provider: IdentityProvider;
  handle: string | null;
  entries: number;
} | null> {
  const [identity] = await db
    .select({
      userId: userIdentities.userId,
      provider: userIdentities.provider,
      handle: userIdentities.handle,
    })
    .from(userIdentities)
    .where(eq(userIdentities.id, identityId))
    .limit(1);
  if (!identity || identity.userId === userId) return null;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(entries)
    .where(eq(entries.userId, identity.userId));
  return { ...identity, entries: n };
}

/**
 * Fold one account into another: its sign-ins and its library move, then it is deleted.
 * Where both hold the same title, the entry edited last is kept. Moved entries lose their
 * "written to the data server" mark, so the next sync writes them to the surviving account's.
 */
export async function mergeUsers(
  db: Db,
  fromUserId: string,
  intoUserId: string,
): Promise<{ moved: number; replaced: number; dropped: number }> {
  if (fromUserId === intoUserId) throw new Error("an account cannot be merged into itself");
  return db.transaction(async (tx) => {
    const replaced = await tx.execute(sql`
      delete from entries kept using entries incoming
      where kept.user_id = ${intoUserId} and incoming.user_id = ${fromUserId}
        and kept.wikidata_id = incoming.wikidata_id and incoming.updated_at > kept.updated_at`);
    const dropped = await tx.execute(sql`
      delete from entries incoming using entries kept
      where kept.user_id = ${intoUserId} and incoming.user_id = ${fromUserId}
        and kept.wikidata_id = incoming.wikidata_id`);
    const moved = await tx
      .update(entries)
      .set({ userId: intoUserId, syncedAt: null })
      .where(eq(entries.userId, fromUserId))
      .returning({ id: entries.id });

    await tx.execute(sql`
      insert into activity_days (user_id, day, changes)
      select ${intoUserId}, day, changes from activity_days where user_id = ${fromUserId}
      on conflict (user_id, day)
      do update set changes = activity_days.changes + excluded.changes`);

    await tx
      .update(creemPurchases)
      .set({ userId: intoUserId })
      .where(eq(creemPurchases.userId, fromUserId));

    await tx
      .update(userIdentities)
      .set({ userId: intoUserId })
      .where(eq(userIdentities.userId, fromUserId));
    // Sessions of the old account name a user that is about to go.
    await tx.delete(sessions).where(eq(sessions.userId, fromUserId));

    await tx.delete(users).where(eq(users.id, fromUserId));
    return { moved: moved.length, replaced: replaced.count, dropped: dropped.count };
  });
}

// ── Merge tickets ───────────────────────────────────────────────────────────

const TICKET_MINUTES = 10;

async function sign(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Proof, good for ten minutes, that the user `userId` signed in to the sign-in `identityId`
 * a moment ago. It travels in a cookie between "that sign-in has its own account" and the
 * user agreeing to merge, so it is signed: an edited cookie must not merge a stranger's account.
 */
export async function issueMergeTicket(
  secret: string,
  userId: string,
  identityId: string,
  now = Date.now(),
): Promise<string> {
  const body = `${userId}.${identityId}.${now + TICKET_MINUTES * 60_000}`;
  return `${body}.${await sign(secret, body)}`;
}

/** The sign-in a ticket vouches for, or null if it is forged, expired or someone else's. */
export async function readMergeTicket(
  secret: string,
  ticket: string | null | undefined,
  userId: string,
  now = Date.now(),
): Promise<string | null> {
  const [forUser, identityId, expires, mac, ...rest] = (ticket ?? "").split(".");
  if (!mac || rest.length > 0 || forUser !== userId || !(Number(expires) > now)) return null;
  const expected = await sign(secret, `${forUser}.${identityId}.${expires}`);
  // Compare digests of the two, so timing says nothing about where they differ.
  return (await hashToken(mac)) === (await hashToken(expected)) ? identityId : null;
}
