/**
 * Accounts and sessions in the database. No cookies or request state here, so this is
 * testable on its own; auth.session.ts is the thin cookie layer on top.
 */
import { and, eq, gt, lt } from "drizzle-orm";
import type { getDb } from "~/db";
import { type IdentityProvider, sessions, subscriptions, userIdentities, users } from "~/db/schema";
import { getActiveTier } from "~/features/subscription/subscription.utils";

type Db = ReturnType<typeof getDb>;

export type SessionData = {
  userId: string;
  handle: string;
  authMethod: IdentityProvider;
  did?: string;
  tier?: string | null;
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
      lastSeenAt: sessions.lastSeenAt,
      provider: userIdentities.provider,
      subject: userIdentities.subject,
      identityHandle: userIdentities.handle,
      userHandle: users.handle,
      subscription: subscriptions,
    })
    .from(sessions)
    .innerJoin(userIdentities, eq(userIdentities.id, sessions.identityId))
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(subscriptions, eq(subscriptions.userId, sessions.userId))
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
    handle: row.identityHandle ?? row.userHandle,
    authMethod: row.provider,
    did: row.provider === "atproto" ? row.subject : undefined,
    tier: getActiveTier(row.subscription),
  };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, await hashToken(token)));
}

/** Sign a user out everywhere. */
export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
