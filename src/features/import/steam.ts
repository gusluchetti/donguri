/**
 * Steam (steamcommunity.com), asked for the games of a profile somebody names, when they ask.
 * This file is all that knows of it. Without its key the import page does not offer it. How to
 * take it out is in docs/outside-services.md.
 */
import * as z from "zod/mini";
import { cleanEnv } from "~/lib/env";
import type { ImportRow } from "./import";

const key = () => cleanEnv(process.env.STEAM_API_KEY);
export const hasSteam = () => !!key();

async function call<T>(schema: z.ZodMiniType<T>, method: string, params: Record<string, string>) {
  const query = new URLSearchParams({ key: key(), format: "json", ...params });
  const response = await fetch(`https://api.steampowered.com/${method}/v1/?${query}`, {
    signal: AbortSignal.timeout(15_000),
  });
  // Without the address, which has the key in it.
  if (!response.ok) throw new Error(`Steam answered ${response.status} to ${method}`);
  return z.object({ response: schema }).parse(await response.json()).response;
}

const named = z.object({ steamid: z.optional(z.string()) });
const owned = z.object({
  games: z.optional(
    z.array(
      z.object({
        appid: z.int(),
        name: z.string(),
        playtime_forever: z.int(),
        has_community_visible_stats: z.optional(z.boolean()),
      }),
    ),
  ),
});
type Game = NonNullable<z.infer<typeof owned>["games"]>[number];
const earned = z.object({
  playerstats: z.object({
    achievements: z.optional(z.array(z.object({ achieved: z.int(), unlocktime: z.int() }))),
  }),
});

/** A profile as people paste it: its address in either form, its number, or its name. */
export function profileIn(text: string): { id: string } | { name: string } | null {
  const [, kind, value] = /(?:^|\/)(id|profiles)\/([^/?#\s]+)/.exec(text.trim()) ?? [];
  const last = value ?? text.trim();
  if (kind !== "id" && /^\d{17}$/.test(last)) return { id: last };
  return kind !== "profiles" && /^[\w-]{2,32}$/.test(last) ? { name: last } : null;
}

/** An import asks about this many games at most, the most played, for this long at most. */
const MOST_ASKED = 500;
const ASKED_AT_ONCE = 16;
const ASKED_FOR_MS = 20_000;

/**
 * The day of the last achievement in each game, by its number. Steam says when a game was last
 * played only to its owner, and this is the nearest it tells anyone else. Each game is a
 * request of its own; one that fails leaves its game without a day.
 */
async function lastDays(steamid: string, games: readonly Game[]): Promise<Map<number, string>> {
  const days = new Map<number, string>();
  const left = games
    .filter((game) => game.playtime_forever > 0 && game.has_community_visible_stats)
    .slice(0, MOST_ASKED);
  const signal = AbortSignal.timeout(ASKED_FOR_MS);
  const ask = async () => {
    for (let game = left.shift(); game && !signal.aborted; game = left.shift()) {
      const query = new URLSearchParams({ key: key(), steamid, appid: String(game.appid) });
      const address = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?${query}`;
      const answer = await fetch(address, { signal })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
      const { achievements = [] } = earned.safeParse(answer).data?.playerstats ?? {};
      const last = Math.max(0, ...achievements.map((a) => (a.achieved ? a.unlocktime : 0)));
      if (last) days.set(game.appid, new Date(last * 1000).toISOString().slice(0, 10));
    }
  };
  await Promise.all(Array.from({ length: ASKED_AT_ONCE }, ask));
  return days;
}

/** Playing a game does not say it was finished: one played is started, any other planned. */
export const gameRow = (game: Game, lastOn?: string) =>
  ({
    title: game.name,
    year: null,
    kinds: ["game"],
    ids: [{ source: "steam", value: String(game.appid) }],
    status: game.playtime_forever > 0 ? "started" : "planned",
    rating: null,
    times: game.playtime_forever > 0 ? [{ done: false }] : [],
    minutesPlayed: game.playtime_forever || undefined,
    lastOn,
  }) satisfies ImportRow;

/** The games of a profile, the most played first, or why there are none: no such profile, or it does not show them. */
export async function steamGames(text: string): Promise<ImportRow[] | "unknown" | "hidden"> {
  const profile = profileIn(text);
  if (!profile) return "unknown";
  const steamid =
    "id" in profile
      ? profile.id
      : (await call(named, "ISteamUser/ResolveVanityURL", { vanityurl: profile.name })).steamid;
  if (!steamid) return "unknown";
  const { games } = await call(owned, "IPlayerService/GetOwnedGames", {
    steamid,
    include_appinfo: "1",
    include_played_free_games: "1",
  });
  if (!games?.length) return "hidden";
  games.sort((a, b) => b.playtime_forever - a.playtime_forever);
  const days = await lastDays(steamid, games);
  return games.map((game) => gameRow(game, days.get(game.appid)));
}
