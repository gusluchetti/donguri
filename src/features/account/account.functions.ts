/**
 * An account as a whole: who is signed in and what they have, what comes back from a sign-in
 * provider, and deleting it. Each needs more than the sign-ins (Plus, the catalog), which is why
 * they stand above features/auth.
 */
import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { getAuthenticatedAgent } from "~/features/auth/auth.agent";
import { resolveHandle } from "~/features/auth/auth.did";
import { OAUTH_PROVIDERS } from "~/features/auth/auth.functions";
import { PgSessionStore, PgStateStore } from "~/features/auth/auth.kv-stores";
import { getOAuthClient } from "~/features/auth/auth.oauth";
import { exchangeCode, oauthStateMatches } from "~/features/auth/auth.providers";
import {
  BRIEF,
  endSession,
  forgetSignIn,
  getSessionData,
  rememberSignIn,
  requireAuth,
  setBrief,
  startSession,
  takeBrief,
  ticketSecret,
} from "~/features/auth/auth.session";
import {
  connectIdentity,
  deleteUser,
  type IdentityProfile,
  issueMergeTicket,
  type SessionData,
  signInWithIdentity,
} from "~/features/auth/auth.store";
import {
  deleteAllRecords,
  syncEntriesWithPds,
  syncReviewsWithPds,
} from "~/features/entries/entries.pds";
import { type Can, canWith } from "~/features/plus/features";
import { hasPlus, stopCharging } from "~/features/plus/plus.access";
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
      throw new Error(m.sign_in_was_canceled_or_failed());
    }
    // No code, a state this server did not hand out (or one used or expired), or one it handed to
    // another browser, whose sign-in must not be finished in this one: the caller's
    // mistake, not a failure here. The page answers it with a 400. The AT client would throw
    // for the state too, but the same way it throws when the exchange itself fails.
    const browser = takeBrief(BRIEF.atproto);
    const started = data.state ? await new PgStateStore().get(data.state) : undefined;
    if (!data.code || !data.state || !browser || started?.appState !== browser) {
      return { to: null };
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
        const agent = await getAuthenticatedAgent(did);
        await syncEntriesWithPds(agent, result.userId, did);
        await syncReviewsWithPds(agent, result.userId, did);
      } catch (err) {
        console.error("[callback] PDS sync failed (sign-in continues):", err);
      }
    }

    log.debug("[callback] signed in", did);
    return { to: result.to };
  });

export const handleOAuthProviderCallback = createServerFn({ method: "GET" })
  .validator(z.object({ provider: z.enum(OAUTH_PROVIDERS), code: z.string(), state: z.string() }))
  .handler(async ({ data }) => {
    if (!oauthStateMatches(takeBrief(BRIEF.oauthState), data.provider, data.state)) {
      // The caller's mistake, not a failure here: the page answers it with a 400.
      return { to: null };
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

/** What the person types to confirm. The server checks it too, so a stray request deletes nothing. */
export const DELETE_PHRASE = "delete my account";

/**
 * Delete the account of whoever is signed in: sign-ins, sessions and entries, in one step that
 * either happens or does not. What is in the person's own AT Protocol account is theirs, and
 * stays unless they ask for it to go; that is done first, while there is still an account to
 * come back to if their server says no.
 */
export const deleteAccount = createServerFn({ method: "POST" })
  .validator(z.object({ confirm: z.literal(DELETE_PHRASE), removeRecords: z.boolean() }))
  .handler(async ({ data }) => {
    const session = await requireAuth();
    try {
      await stopCharging(session.userId);
    } catch (err) {
      console.error("[delete-account] canceling Plus failed:", err);
      throw new Error(m.could_not_cancel_your_plus_so());
    }
    if (data.removeRecords) {
      if (!session.did) throw new Error(m.sign_in_with_bluesky_to_remove());
      let agent: Awaited<ReturnType<typeof getAuthenticatedAgent>>;
      try {
        agent = await getAuthenticatedAgent(session.did);
        await deleteAllRecords(agent, session.did);
      } catch (err) {
        if (err instanceof Error && err.message === "SESSION_EXPIRED") throw err;
        console.error("[delete-account] removing the AT Protocol records failed:", err);
        throw new Error(m.could_not_remove_your_catalog_from());
      }
    }

    const removed = await deleteUser(getDb(), session.userId);
    // Give up our access to the person's data server. The account is gone either way, and so
    // are the keys we held, whether or not their server answers.
    for (const did of removed?.dids ?? []) {
      try {
        await (await getOAuthClient()).revoke(did);
      } catch (err) {
        console.error("[delete-account] AT Protocol revocation failed:", err);
      }
      await new PgSessionStore().del(did);
    }
    await endSession();
    forgetSignIn();
    if (removed) {
      log.info(
        `[delete-account] an account was deleted: ${removed.entries} entries, ${removed.signIns} sign-ins`,
      );
    }
    return { ok: true };
  });
