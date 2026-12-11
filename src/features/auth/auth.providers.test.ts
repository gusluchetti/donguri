import { afterEach, describe, expect, it, vi } from "vitest";
import {
  exchangeGitHubCode,
  exchangeGoogleCode,
  oauthStateMatches,
  oauthStateValue,
} from "./auth.providers";

const json = (body: unknown, ok = true) =>
  ({ ok, json: async () => body, text: async () => JSON.stringify(body) }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe("oauthStateMatches", () => {
  const expected = oauthStateValue("google", "abc-123");

  it("accepts the state this browser was sent off with", () => {
    expect(oauthStateMatches(expected, "google", "abc-123")).toBe(true);
  });

  it("rejects a different state, a different provider, and a missing cookie or state", () => {
    expect(oauthStateMatches(expected, "google", "abc-124")).toBe(false);
    expect(oauthStateMatches(expected, "github", "abc-123")).toBe(false);
    expect(oauthStateMatches(null, "google", "abc-123")).toBe(false);
    expect(oauthStateMatches(expected, "google", undefined)).toBe(false);
    expect(oauthStateMatches("", "google", "")).toBe(false);
  });
});

describe("exchangeGoogleCode", () => {
  it("reads the account from the id token, including non-ASCII names", async () => {
    const claims = { sub: "1077", email: "luís@example.com", picture: "https://img.example/a" };
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      json({ id_token: `h.${payload}.s` }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const profile = await exchangeGoogleCode(
      "the-code",
      "https://dev.example/auth/google/callback",
    );

    expect(profile).toEqual({
      providerId: "1077",
      name: "luís",
      email: "luís@example.com",
      avatarUrl: "https://img.example/a",
    });
    const body = fetchMock.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get("code")).toBe("the-code");
    expect(body.get("redirect_uri")).toBe("https://dev.example/auth/google/callback");
  });

  it("fails when Google refuses the code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "invalid_grant" }, false)),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(exchangeGoogleCode("bad", "https://dev.example/cb")).rejects.toThrow();
  });
});

describe("exchangeGitHubCode", () => {
  it("uses the numeric id as the subject and falls back to the verified primary email", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("access_token")) return json({ access_token: "t" });
      if (url.endsWith("/user")) {
        return json({ id: 42, login: "octo", name: null, email: null, avatar_url: null });
      }
      return json([
        { email: "old@example.com", primary: false, verified: true },
        { email: "octo@example.com", primary: true, verified: true },
      ]);
    });
    vi.stubGlobal("fetch", fetchMock);

    expect(await exchangeGitHubCode("c", "https://dev.example/cb")).toEqual({
      providerId: "42",
      name: "octo",
      email: "octo@example.com",
      avatarUrl: null,
    });
  });

  it("fails when GitHub returns an error instead of a token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "bad_verification_code" })),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(exchangeGitHubCode("bad", "https://dev.example/cb")).rejects.toThrow();
  });
});
