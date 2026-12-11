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
  endSession,
  getSessionData,
  setOAuthState,
  startSession,
  takeOAuthState,
} from "~/features/auth/auth.session";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { syncEntriesWithPds } from "~/features/entries/entries.pds";
import { cleanEnv } from "~/lib/env";
import { log } from "~/lib/logger";

export type { SessionData } from "~/features/auth/auth.store";

export const getAuthState = createServerFn({ method: "GET" }).handler(() => getSessionData());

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
    }),
  )
  .handler(async ({ data }) => {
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

    const { userId, identityId } = await signInWithIdentity(getDb(), {
      provider: "atproto",
      subject: did,
      handle,
    });

    // Bring the library and the user's PDS in line. Never blocks signing in.
    try {
      await syncEntriesWithPds(await getAuthenticatedAgent(did), userId, did);
    } catch (err) {
      console.error("[callback] PDS sync failed (sign-in continues):", err);
    }

    await startSession(userId, identityId);
    log.debug("[callback] signed in", did);
    return { did, handle };
  });

// ── Google and GitHub ───────────────────────────────────────────────────────

const providerSchema = z.enum(["google", "github"]);

const ENV_FOR_PROVIDER: Record<Provider, string> = {
  google: "GOOGLE_CLIENT_ID",
  github: "GITHUB_CLIENT_ID",
};

/** Which sign-in methods this server is configured for; the page hides the others. */
export const getSignInMethods = createServerFn({ method: "GET" }).handler(() => ({
  atproto: Boolean(cleanEnv(process.env.OAUTH_PRIVATE_KEY_JWK)),
  google: Boolean(cleanEnv(process.env.GOOGLE_CLIENT_ID)),
  github: Boolean(cleanEnv(process.env.GITHUB_CLIENT_ID)),
}));

export const initiateOAuthLogin = createServerFn({ method: "POST" })
  .validator(z.object({ provider: providerSchema }))
  .handler(async ({ data }) => {
    const envVar = ENV_FOR_PROVIDER[data.provider];
    if (!cleanEnv(process.env[envVar])) throw new Error(`${envVar} is not configured`);
    const state = crypto.randomUUID();
    setOAuthState(oauthStateValue(data.provider, state));
    return { url: getAuthUrl(data.provider, state) };
  });

export const handleOAuthProviderCallback = createServerFn({ method: "GET" })
  .validator(z.object({ provider: providerSchema, code: z.string(), state: z.string() }))
  .handler(async ({ data }) => {
    if (!oauthStateMatches(takeOAuthState(), data.provider, data.state)) {
      throw new Error("Sign-in did not start in this browser. Please try again.");
    }
    const profile = await exchangeCode(data.provider, data.code);
    const { userId, identityId } = await signInWithIdentity(getDb(), {
      provider: data.provider,
      subject: profile.providerId,
      handle: profile.name,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
    });
    await startSession(userId, identityId);
    return { ok: true };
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
