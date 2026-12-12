import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { getAuthenticatedAgent } from "~/features/auth/auth.agent";
import { resolveHandle } from "~/features/auth/auth.did";
import { getOAuthClient } from "~/features/auth/auth.oauth";
import {
  exchangeCode,
  getAuthUrl,
  oauthStateMatches,
  oauthStateValue,
  type Provider,
} from "~/features/auth/auth.providers";
import {
  BRIEF,
  endSession,
  getSessionData,
  lastSignIn,
  readBrief,
  rememberSignIn,
  requireAuth,
  setBrief,
  startSession,
  takeBrief,
} from "~/features/auth/auth.session";
import {
  connectIdentity,
  disconnectIdentity,
  type IdentityProfile,
  issueMergeTicket,
  listIdentities,
  mergeUsers,
  otherAccount,
  readMergeTicket,
  signInWithIdentity,
} from "~/features/auth/auth.store";
import { syncEntriesWithPds } from "~/features/entries/entries.pds";
import { cleanEnv } from "~/lib/env";
import { log } from "~/lib/logger";

export type { SessionData } from "~/features/auth/auth.store";

export const getAuthState = createServerFn({ method: "GET" }).handler(() => getSessionData());

// ── What a callback does with a proven sign-in ──────────────────────────────

function ticketSecret(): string {
  const secret = cleanEnv(process.env.SESSION_SECRET);
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  return secret;
}

/** Mark the sign-in about to start as "add this to my account". */
async function beginConnect(): Promise<void> {
  setBrief(BRIEF.connect, (await requireAuth()).userId);
}

/**
 * The end of every provider's callback. Usually that signs the user in. If they are already
 * signed in and asked to connect this sign-in, it is added to their account instead; and if
 * it already has an account of its own, nothing changes until they agree to merge the two.
 */
async function finishSignIn(
  profile: IdentityProfile,
): Promise<{ to: "/settings" } | { to: "/"; userId: string }> {
  const db = getDb();
  const connectFor = takeBrief(BRIEF.connect);
  const session = connectFor ? await getSessionData() : null;
  if (session && session.userId === connectFor) {
    const result = await connectIdentity(db, session.userId, profile);
    if (result.outcome === "taken") {
      setBrief(
        BRIEF.merge,
        await issueMergeTicket(ticketSecret(), session.userId, result.identityId),
      );
    }
    return { to: "/settings" };
  }

  const { userId, identityId } = await signInWithIdentity(db, profile);
  await startSession(userId, identityId);
  rememberSignIn(profile.provider);
  return { to: "/", userId };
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
        throw new Error("Sign-in is not working on our side right now. Please try again shortly.");
      }
      throw new Error("Could not sign in. Please check your handle and try again.");
    }
  });

export const handleOAuthCallback = createServerFn({ method: "GET" })
  .validator(
    z.object({
      code: z.optional(z.string()),
      state: z.optional(z.string()),
      iss: z.optional(z.string()),
      error: z.optional(z.string()),
      error_description: z.optional(z.string()),
    }),
  )
  .handler(async ({ data }) => {
    if (data.error) {
      console.error("[callback] OAuth error from PDS:", data.error, data.error_description);
      throw new Error("Authentication was denied or failed. Please try again.");
    }
    if (!data.code || !data.state) {
      throw new Error("Missing required OAuth parameters (code/state).");
    }

    const params = new URLSearchParams({ code: data.code, state: data.state });
    if (data.iss) params.set("iss", data.iss);

    // The AT client checks `state` itself, against what it stored before the redirect.
    const client = await getOAuthClient();
    const { session } = await client.callback(params);
    const did = session.did;
    const handle = await resolveHandle(did);

    const result = await finishSignIn({ provider: "atproto", subject: did, handle });

    // Signing in brings the library and the user's PDS in line; it never blocks signing in.
    // Connecting does not: the library goes to the PDS the first time they sign in this way.
    if (result.to === "/") {
      try {
        await syncEntriesWithPds(await getAuthenticatedAgent(did), result.userId, did);
      } catch (err) {
        console.error("[callback] PDS sync failed (sign-in continues):", err);
      }
    }

    log.debug("[callback] signed in", did);
    return { to: result.to };
  });

// ── Google and GitHub ───────────────────────────────────────────────────────

const providerSchema = z.enum(["google", "github"]);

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
  .validator(z.object({ provider: providerSchema, connect: z.optional(z.boolean()) }))
  .handler(async ({ data }) => {
    const envVar = ENV_FOR_PROVIDER[data.provider];
    if (!cleanEnv(process.env[envVar])) throw new Error(`${envVar} is not configured`);
    if (data.connect) await beginConnect();
    const state = crypto.randomUUID();
    setBrief(BRIEF.oauthState, oauthStateValue(data.provider, state));
    return { url: getAuthUrl(data.provider, state) };
  });

export const handleOAuthProviderCallback = createServerFn({ method: "GET" })
  .validator(z.object({ provider: providerSchema, code: z.string(), state: z.string() }))
  .handler(async ({ data }) => {
    if (!oauthStateMatches(takeBrief(BRIEF.oauthState), data.provider, data.state)) {
      throw new Error("Sign-in did not start in this browser. Please try again.");
    }
    const profile = await exchangeCode(data.provider, data.code);
    const result = await finishSignIn({
      provider: data.provider,
      subject: profile.providerId,
      handle: profile.name,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
    });
    return { to: result.to };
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
    if (!removed) throw new Error("That sign-in cannot be disconnected.");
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
    if (!other) throw new Error("That took too long. Please connect the sign-in again.");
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
