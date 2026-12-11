/**
 * Generic OAuth provider config + flow.
 *
 * Each provider is described by a config object. The authorization URL is
 * built generically; code exchange stays provider-specific because the
 * token responses genuinely differ (Google: JWT id_token, GitHub: bearer +
 * API call).
 */
import { cleanEnv, getPublicUrl } from "~/lib/env";

export type Provider = "google" | "github";

interface UserProfile {
  providerId: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
}

interface OAuthProviderConfig {
  name: Provider;
  label: string;
  authEndpoint: string;
  tokenEndpoint: string;
  scope: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  callbackPath: string;
  extraAuthParams?: Record<string, string>;
  exchangeCode: (code: string, redirectUri: string) => Promise<UserProfile>;
}

export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<UserProfile> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cleanEnv(process.env.GOOGLE_CLIENT_ID),
      client_secret: cleanEnv(process.env.GOOGLE_CLIENT_SECRET),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    console.error("[oauth:google] token exchange failed:", text);
    throw new Error("Google token exchange failed");
  }

  const { id_token } = (await tokenRes.json()) as { id_token: string };

  // Decode JWT payload (no verification needed — we trust Google's TLS + we just fetched it)
  // Use TextDecoder to handle UTF-8 names correctly (atob mangles multi-byte chars like í)
  const b64 = id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const payload = JSON.parse(new TextDecoder().decode(bytes));

  return {
    providerId: payload.sub,
    name: payload.email?.split("@")[0] || "User",
    email: payload.email || null,
    avatarUrl: payload.picture || null,
  };
}

export async function exchangeGitHubCode(code: string, redirectUri: string): Promise<UserProfile> {
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      client_id: cleanEnv(process.env.GITHUB_CLIENT_ID),
      client_secret: cleanEnv(process.env.GITHUB_CLIENT_SECRET),
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    console.error("[oauth:github] token exchange failed:", text);
    throw new Error("GitHub token exchange failed");
  }

  const { access_token, error } = (await tokenRes.json()) as {
    access_token?: string;
    error?: string;
  };
  if (error || !access_token) {
    console.error("[oauth:github] token error:", error);
    throw new Error("GitHub token exchange failed");
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${access_token}`,
      Accept: "application/vnd.github+json",
    },
  });

  if (!userRes.ok) {
    throw new Error("GitHub user fetch failed");
  }

  const user = (await userRes.json()) as {
    id: number;
    login: string;
    name: string | null;
    email: string | null;
    avatar_url: string | null;
  };

  // /user only returns public email — fetch primary verified email if missing
  let email = user.email;
  if (!email) {
    try {
      const emailsRes = await fetch("https://api.github.com/user/emails", {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/vnd.github+json",
        },
      });
      if (emailsRes.ok) {
        const emails = (await emailsRes.json()) as {
          email: string;
          primary: boolean;
          verified: boolean;
        }[];
        email = emails.find((e) => e.primary && e.verified)?.email ?? null;
      }
    } catch {
      // Non-critical — continue without email
    }
  }

  return {
    providerId: String(user.id),
    name: user.login,
    email,
    avatarUrl: user.avatar_url,
  };
}

const PROVIDERS: Record<Provider, OAuthProviderConfig> = {
  google: {
    name: "google",
    label: "Google",
    authEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    callbackPath: "/auth/google/callback",
    extraAuthParams: { access_type: "online", prompt: "select_account" },
    exchangeCode: exchangeGoogleCode,
  },
  github: {
    name: "github",
    label: "GitHub",
    authEndpoint: "https://github.com/login/oauth/authorize",
    tokenEndpoint: "https://github.com/login/oauth/access_token",
    scope: "read:user user:email",
    clientIdEnv: "GITHUB_CLIENT_ID",
    clientSecretEnv: "GITHUB_CLIENT_SECRET",
    callbackPath: "/auth/github/callback",
    exchangeCode: exchangeGitHubCode,
  },
};

export function getAuthUrl(provider: Provider, state: string): string {
  const config = PROVIDERS[provider];
  const publicUrl = getPublicUrl();
  const params = new URLSearchParams({
    client_id: cleanEnv(process.env[config.clientIdEnv]),
    redirect_uri: `${publicUrl}${config.callbackPath}`,
    scope: config.scope,
    state,
    ...config.extraAuthParams,
  });
  // Google expects response_type
  if (provider === "google") params.set("response_type", "code");
  return `${config.authEndpoint}?${params}`;
}

/** The value kept in a cookie across the redirect: which provider, and the random state sent to it. */
export function oauthStateValue(provider: Provider, state: string): string {
  return `${provider}:${state}`;
}

/**
 * True only when the callback's `state` is the one this browser was sent off with.
 * Without this check anyone could finish a sign-in in a victim's browser with their own code.
 */
export function oauthStateMatches(
  expected: string | null | undefined,
  provider: Provider,
  state: string | null | undefined,
): boolean {
  if (!expected || !state) return false;
  const actual = oauthStateValue(provider, state);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Trade the callback's code for the account it belongs to. */
export function exchangeCode(provider: Provider, code: string): Promise<UserProfile> {
  const config = PROVIDERS[provider];
  return config.exchangeCode(code, `${getPublicUrl()}${config.callbackPath}`);
}
