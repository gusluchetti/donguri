/**
 * Server-only session helpers: the cookie layer over auth.store.ts.
 *
 * This module touches @tanstack/react-start/server (cookies) and must
 * NEVER be imported at the top level of a file that routes reach on
 * the client.  It should only be referenced inside createServerFn
 * handler bodies so TanStack Start's dead-code elimination can strip
 * the import on the client bundle.
 */
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { getDb } from "~/db";
import {
  createSession,
  deleteSession,
  readSession,
  SESSION_DAYS,
  type SessionData,
} from "./auth.store";

export type { SessionData } from "./auth.store";

const COOKIE_NAME = "donguri-session";
const secure = () => process.env.NODE_ENV !== "development";

/** Start a session for a user who has just proven who they are. */
export async function startSession(userId: string, identityId: string): Promise<void> {
  const token = await createSession(getDb(), { userId, identityId });
  setCookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    path: "/",
  });
}

export async function getSessionData(): Promise<SessionData | null> {
  const token = getCookie(COOKIE_NAME);
  if (!token) return null;
  return readSession(getDb(), token);
}

/** Sign out: the session row is deleted, so a copied cookie stops working too. */
export async function endSession(): Promise<void> {
  const token = getCookie(COOKIE_NAME);
  if (token) await deleteSession(getDb(), token);
  deleteCookie(COOKIE_NAME, { path: "/" });
}

export async function requireAuth(): Promise<SessionData> {
  const session = await getSessionData();
  if (!session) throw new Error("Not authenticated");
  return session;
}

// ── One-time values carried across an OAuth redirect ────────────────────────

const STATE_COOKIE = "donguri-oauth-state";

export function setOAuthState(value: string): void {
  setCookie(STATE_COOKIE, value, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/",
  });
}

/** Read the state set before the redirect and forget it: each value is good for one callback. */
export function takeOAuthState(): string | null {
  const value = getCookie(STATE_COOKIE) ?? null;
  deleteCookie(STATE_COOKIE, { path: "/" });
  return value;
}
