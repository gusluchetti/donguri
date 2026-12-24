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
import { IDENTITY_PROVIDERS, type IdentityProvider } from "~/db/schema";
import { backTo } from "~/lib/back-to";
import { cleanEnv } from "~/lib/env";
import { note } from "~/lib/request-log";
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
  const session = await readSession(getDb(), token);
  if (session) note({ user: session.userId });
  return session;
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

// ── Short-lived values carried across a redirect ────────────────────────────

/** Ten-minute cookies: what a sign-in in progress has to remember while the browser is away. */
export const BRIEF = {
  /** Google and GitHub: the `state` sent with the redirect. */
  oauthState: "donguri-oauth-state",
  /** The user who asked to connect another sign-in, so the callback adds it to them. */
  connect: "donguri-connect",
  /** A signed ticket: that sign-in has its own account, and merging awaits a yes. */
  merge: "donguri-merge",
  /** The page the person was on when they went to sign in. */
  back: "donguri-back",
} as const;
type Brief = (typeof BRIEF)[keyof typeof BRIEF];

export function setBrief(name: Brief, value: string): void {
  setCookie(name, value, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/",
  });
}

export function readBrief(name: Brief): string | null {
  return getCookie(name) ?? null;
}

/** Read a value and forget it: each is good for one use. */
export function takeBrief(name: Brief): string | null {
  const value = readBrief(name);
  deleteCookie(name, { path: "/" });
  return value;
}

/** Remember where a sign-in started, or forget where the one before did. */
export function rememberBack(address: string | undefined): void {
  const back = backTo(address);
  if (back) setBrief(BRIEF.back, back);
  else takeBrief(BRIEF.back);
}

// ── Which sign-in this browser used last ────────────────────────────────────

const LAST_USED_COOKIE = "donguri-last-sign-in";

/** Kept for a year and across signing out; it only decides which button gets a marker. */
export function rememberSignIn(provider: IdentityProvider): void {
  setCookie(LAST_USED_COOKIE, provider, {
    httpOnly: true,
    secure: secure(),
    sameSite: "lax",
    maxAge: 365 * 24 * 60 * 60,
    path: "/",
  });
}

/** For an account that was deleted: nothing of it stays on the device. */
export function forgetSignIn(): void {
  deleteCookie(LAST_USED_COOKIE, { path: "/" });
}

export function lastSignIn(): IdentityProvider | null {
  const value = getCookie(LAST_USED_COOKIE);
  return IDENTITY_PROVIDERS.find((p) => p === value) ?? null;
}

/** What signs the ticket of a merge waiting for its answer (auth.store.ts). */
export function ticketSecret(): string {
  const secret = cleanEnv(process.env.SESSION_SECRET);
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  return secret;
}
