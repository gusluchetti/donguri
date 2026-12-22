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
    z.array(z.object({ appid: z.int(), name: z.string(), playtime_forever: z.int() })),
  ),
});

/** A profile as people paste it: its address in either form, its number, or its name. */
export function profileIn(text: string): { id: string } | { name: string } | null {
  const [, kind, value] = /(?:^|\/)(id|profiles)\/([^/?#\s]+)/.exec(text.trim()) ?? [];
  const last = value ?? text.trim();
  if (kind !== "id" && /^\d{17}$/.test(last)) return { id: last };
  return kind !== "profiles" && /^[\w-]{2,32}$/.test(last) ? { name: last } : null;
}

/** Playing a game does not say it was finished: one played is started, any other planned. */
export const gameRow = (game: { appid: number; name: string; playtime_forever: number }) =>
  ({
    title: game.name,
    year: null,
    kinds: ["game"],
    ids: [{ source: "steam", value: String(game.appid) }],
    status: game.playtime_forever > 0 ? "started" : "planned",
    rating: null,
    times: game.playtime_forever > 0 ? [{ done: false }] : [],
  }) satisfies ImportRow;

/** The games of a profile, or why there are none: no such profile, or it does not show them. */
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
  return games?.length ? games.map(gameRow) : "hidden";
}
