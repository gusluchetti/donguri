import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hasSteam, profileIn, steamGames } from "./steam";

const ID = "76561190000000000";
const answers = (byMethod: Record<string, unknown>) =>
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json({ response: byMethod[url.split("/")[4]] }),
  );
beforeEach(() => vi.stubEnv("STEAM_API_KEY", "key"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("is off without a key", () => {
  expect(hasSteam()).toBe(true);
  vi.stubEnv("STEAM_API_KEY", "");
  expect(hasSteam()).toBe(false);
});

it("knows a profile by its address, number or name", () => {
  expect(profileIn(`https://steamcommunity.com/profiles/${ID}/`)).toEqual({ id: ID });
  expect(profileIn(" steamcommunity.com/id/some_one?l=x ")).toEqual({ name: "some_one" });
  expect(profileIn(ID)).toEqual({ id: ID });
  expect(profileIn("some_one")).toEqual({ name: "some_one" });
  expect(profileIn("not a profile")).toBeNull();
});

it("takes a played game as started and any other as planned, never done", async () => {
  answers({
    ResolveVanityURL: { success: 1, steamid: ID },
    GetOwnedGames: {
      game_count: 2,
      games: [
        { appid: 620, name: "Portal 2", playtime_forever: 900 },
        { appid: 10, name: "Old", playtime_forever: 0 },
      ],
    },
  });
  expect(await steamGames("some_one")).toMatchObject([
    { ids: [{ source: "steam", value: "620" }], status: "started", times: [{ done: false }] },
    { ids: [{ source: "steam", value: "10" }], status: "planned", times: [] },
  ]);
});

it("says whether the profile is unknown or hides its games", async () => {
  answers({ ResolveVanityURL: { success: 42 }, GetOwnedGames: {} });
  expect(await steamGames("nobody_here")).toBe("unknown");
  expect(await steamGames(ID)).toBe("hidden");
});
