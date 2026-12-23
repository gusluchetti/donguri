import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { getOAuthClient } from "~/features/auth/auth.oauth";
import { getAuthUrl, oauthStateValue, type Provider } from "~/features/auth/auth.providers";
import {
  BRIEF,
  endSession,
  getSessionData,
  lastSignIn,
  readBrief,
  requireAuth,
  setBrief,
  takeBrief,
  ticketSecret,
} from "~/features/auth/auth.session";
import {
  disconnectIdentity,
  listIdentities,
  mergeUsers,
  otherAccount,
  readMergeTicket,
  type SessionData,
} from "~/features/auth/auth.store";
import { type Can, canWith } from "~/features/plus/features";
import { hasPlus } from "~/features/plus/plus.access";
import { cleanEnv } from "~/lib/env";
import { log } from "~/lib/logger";
import { m } from "~/paraglide/messages";

/** The signed-in person, as the pages know them. */
export type AuthState = SessionData & {
  /** They have the paid extras (features/plus). Where nothing is for sale, nobody does. */
  plus: boolean;
  /** Each feature, and whether they have it: for drawing locks. The server asks again. */
  can: Can;
};

export const getAuthState = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthState | null> => {
    const session = await getSessionData();
    if (!session) return null;
    const plus = await hasPlus(session.userId);
    return { ...session, plus, can: canWith(plus) };
  },
);

/** Mark the sign-in about to start as "add this to my account". */
async function beginConnect(): Promise<void> {
  setBrief(BRIEF.connect, (await requireAuth()).userId);
}

// ── AT Protocol ─────────────────────────────────────────────────────────────

const BLUESKY_SIGN_IN = "https://bsky.social";

/** An error and the chain of causes behind it, on one line. */
function describeError(err: unknown): string {
  const parts: string[] = [];
  for (let e = err; e && parts.length < 5; e = (e as { cause?: unknown }).cause) {
    parts.push(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  }
  return parts.join(" <- ");
}

export const initiateLogin = createServerFn({ method: "POST" })
  .validator(
    z.object({
      handle: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(253))),
      /** Add the sign-in to the account already signed in, rather than signing in. */
      connect: z.optional(z.boolean()),
    }),
  )
  .handler(async ({ data }) => {
    if (data.connect) await beginConnect();
    try {
      const client = await getOAuthClient();
      // A handle says which server holds the account. Without one, start at Bluesky's own
      // sign-in page, which asks; that covers every account hosted by Bluesky.
      const url = await client.authorize(data.handle ?? BLUESKY_SIGN_IN);
      return { url: url.toString() };
    } catch (err) {
      console.error("[login] failed:", err);
      // On a developer's machine, show the real reason on the page.
      if (process.env.NODE_ENV === "development") {
        throw new Error(`Could not sign in (dev detail): ${describeError(err)}`);
      }
      // The user's server refused us, as opposed to the handle not being found. The usual
      // cause is this machine's clock running ahead: the signed request is "from the future".
      if (err instanceof Error && /invalid_client|client_assertion/.test(err.message)) {
        throw new Error(m.sign_in_is_not_working_on());
      }
      throw new Error(m.could_not_sign_in_check_your());
    }
  });

// ── Google and GitHub ───────────────────────────────────────────────────────

export const OAUTH_PROVIDERS = ["google", "github"] as const satisfies readonly Provider[];

const ENV_FOR_PROVIDER: Record<Provider, string> = {
  google: "GOOGLE_CLIENT_ID",
  github: "GITHUB_CLIENT_ID",
};

/**
 * Which sign-in methods this server is configured for (the page hides the others), and
 * which one this browser used last.
 */
export const getSignInMethods = createServerFn({ method: "GET" }).handler(() => ({
  atproto: Boolean(cleanEnv(process.env.OAUTH_PRIVATE_KEY_JWK)),
  google: Boolean(cleanEnv(process.env.GOOGLE_CLIENT_ID)),
  github: Boolean(cleanEnv(process.env.GITHUB_CLIENT_ID)),
  lastUsed: lastSignIn(),
}));

export const initiateOAuthLogin = createServerFn({ method: "POST" })
  .validator(z.object({ provider: z.enum(OAUTH_PROVIDERS), connect: z.optional(z.boolean()) }))
  .handler(async ({ data }) => {
    const envVar = ENV_FOR_PROVIDER[data.provider];
    if (!cleanEnv(process.env[envVar])) throw new Error(`${envVar} is not configured`);
    if (data.connect) await beginConnect();
    const state = crypto.randomUUID();
    setBrief(BRIEF.oauthState, oauthStateValue(data.provider, state));
    return { url: getAuthUrl(data.provider, state) };
  });

// ── Several sign-ins on one account ─────────────────────────────────────────

/** The account a pending merge ticket points at, if the ticket is this user's and still good. */
async function pendingMerge(userId: string) {
  const identityId = await readMergeTicket(ticketSecret(), readBrief(BRIEF.merge), userId);
  return identityId ? otherAccount(getDb(), identityId, userId) : null;
}

/** The settings page: this account's sign-ins, and a merge waiting for an answer, if any. */
export const getConnectedSignIns = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireAuth();
  const [signIns, merge] = await Promise.all([
    listIdentities(getDb(), session.userId),
    pendingMerge(session.userId),
  ]);
  return {
    signIns: signIns.map((s) => ({
      ...s,
      lastLoginAt: s.lastLoginAt.toISOString(),
      current: s.id === session.identityId,
    })),
    merge: merge && { provider: merge.provider, handle: merge.handle, entries: merge.entries },
  };
});

/** Remove a sign-in from the account; never the one this session is using. */
export const disconnectSignIn = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const removed = await disconnectIdentity(getDb(), await requireAuth(), data.id);
    if (!removed) throw new Error(m.that_sign_in_cannot_be_disconnected());
    // Also give up our access to the user's data server; the sign-in is gone either way.
    if (removed.provider === "atproto") {
      try {
        await (await getOAuthClient()).revoke(removed.subject);
      } catch (err) {
        console.error("[disconnect] AT Protocol revocation failed:", err);
      }
    }
    return { ok: true };
  });

/** Answer the merge prompt. Either way the ticket is spent. */
export const answerMerge = createServerFn({ method: "POST" })
  .validator(z.object({ merge: z.boolean() }))
  .handler(async ({ data }) => {
    const session = await requireAuth();
    const other = await pendingMerge(session.userId);
    takeBrief(BRIEF.merge);
    if (!data.merge) return { merged: false };
    if (!other) throw new Error(m.that_took_too_long_connect_the());
    const counts = await mergeUsers(getDb(), other.userId, session.userId);
    log.debug("[merge] accounts merged", counts);
    return { merged: true };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const session = await getSessionData();
  if (session?.did) {
    try {
      const client = await getOAuthClient();
      await client.revoke(session.did);
    } catch (err) {
      console.error("[logout] AT Protocol revocation failed:", err);
    }
  }
  await endSession();
  return { ok: true };
});
