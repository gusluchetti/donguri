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

it("brings the time played and the day of the last achievement, the most played first", async () => {
  const day = (iso: string) => Date.parse(iso) / 1000;
  const game = (appid: number, minutes: number, stats = true) => ({
    appid,
    name: String(appid),
    playtime_forever: minutes,
    has_community_visible_stats: stats,
  });
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (!url.includes("GetPlayerAchievements")) {
      const games = [game(1, 30), game(2, 9000), game(3, 0), game(4, 20, false), game(5, 10)];
      return Response.json({ response: { games } });
    }
    const appid = new URL(url).searchParams.get("appid") ?? "";
    asked.push(appid);
    // One game Steam will not answer for: it is only left without a day.
    if (appid === "1") return new Response("no", { status: 403 });
    const achievements =
      appid === "5"
        ? [{ achieved: 0, unlocktime: 0 }]
        : [
            { achieved: 1, unlocktime: day("2024-05-06T23:00:00Z") },
            { achieved: 1, unlocktime: day("2019-01-02T03:00:00Z") },
          ];
    return Response.json({ playerstats: { success: true, achievements } });
  });
  const rows = await steamGames(ID);
  expect(rows).toMatchObject([
    { title: "2", minutesPlayed: 9000, lastOn: "2024-05-06" },
    { title: "1", minutesPlayed: 30, lastOn: undefined },
    { title: "4", minutesPlayed: 20, lastOn: undefined },
    { title: "5", minutesPlayed: 10, lastOn: undefined },
    { title: "3", minutesPlayed: undefined, status: "planned" },
  ]);
  expect(asked.sort()).toEqual(["1", "2", "5"]);
});

it("says whether the profile is unknown or hides its games", async () => {
  answers({ ResolveVanityURL: { success: 42 }, GetOwnedGames: {} });
  expect(await steamGames("nobody_here")).toBe("unknown");
  expect(await steamGames(ID)).toBe("hidden");
});
