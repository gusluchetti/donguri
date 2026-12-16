/**
 * IGDB (https://api-docs.igdb.com), for games: how many times people on IGDB.com have put a
 * game on a list (want to play, playing, played), and how often its page there was visited.
 * Three games in four have no Wikipedia page, so page views and sitelinks say nothing about
 * them; this is what orders those (see LIFTS in popularity.ts).
 *
 *   igdb   daily from cron: find our games on IGDB by the slug Wikidata keeps (P5794), read
 *          their numbers, store them, then score every work again. About 1,600 requests and
 *          seven minutes for 155,000 games
 *
 * IGDB's terms (their answer of 2026-12-17): free, for a paid product too; credit IGDB.com where
 * people can find it; keep the data on our server; never pass it on (not in our API, an export
 * or a dataset). The key is a Twitch application's Client ID and Client Secret. Without one the
 * stage does nothing and the numbers already stored stay in use.
 *
 * Everything of IGDB's is here, in the `igdb_games` table, in the `igdb` line of LIFTS in
 * popularity.ts and in the credit lines. Taking it out is in docs/outside-services.md.
 */
import { sql } from "drizzle-orm";
import { getDb } from "~/db";
import { rescore } from "./popularity";
import type { Counts, StageOptions } from "./stages";

const TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const API = "https://api.igdb.com/v4/";
/** The most rows IGDB gives in one answer. */
const PER_REQUEST = 500;
/** IGDB allows 4 requests a second. */
const SPACING_MS = 260;
const ATTEMPTS = 5;

/**
 * IGDB's "popularity primitives" by its own ids (the PopScore section of its docs). The other
 * primitives are Steam's, and cover under two thousand games.
 */
const VISITS = 1;
const LISTS = { wantToPlay: 2, playing: 3, played: 4 };

/** Fewer games found than this share of those known before is a bad run, not news. */
export const MIN_FOUND_SHARE = 0.5;

export interface IgdbNumbers {
  lists: number;
  visits: number;
}

interface Key {
  clientId: string;
  token: string;
}

/**
 * A slug that can sit between quotes in a query. Wikidata holds a few values that are not slugs
 * (a full address, a name with spaces); IGDB's own include the likes of "wall$treet".
 */
export const isSlug = (value: string): boolean => /^[^\s"\\/:]+$/.test(value);

export const gamesQuery = (slugs: string[]): string =>
  `fields slug; where slug = (${slugs.map((slug) => `"${slug}"`).join(",")}); limit ${PER_REQUEST};`;

export const valuesQuery = (type: number, games: number[]): string =>
  `fields game_id,value; where popularity_type = ${type} & game_id = (${games.join(",")}); limit ${PER_REQUEST};`;

/**
 * IGDB gives each number as the game's share of the total ("0.000001916" of all visits). The
 * smallest share anyone has is one visit, or one list entry, so dividing by it gives counts
 * back, which is what the score's log scale is made for.
 */
export function asCounts(shares: ReadonlyMap<number, number>): Map<number, number> {
  let one = Infinity;
  for (const share of shares.values()) if (share > 0 && share < one) one = share;
  const counts = new Map<number, number>();
  for (const [game, share] of shares) if (share > 0) counts.set(game, Math.round(share / one));
  return counts;
}

async function signIn(clientId: string, clientSecret: string): Promise<Key> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
  });
  if (!response.ok) throw new Error(`Twitch answered ${response.status} for an IGDB token`);
  const { access_token } = (await response.json()) as { access_token: string };
  return { clientId, token: access_token };
}

let lastAsked = 0;

/** One request, no sooner than SPACING_MS after the last; a busy or failing server is asked again. */
async function ask<T>(key: Key, endpoint: string, query: string): Promise<T[]> {
  for (let attempt = 1; ; attempt++) {
    const wait = lastAsked + SPACING_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastAsked = Date.now();
    const response = await fetch(API + endpoint, {
      method: "POST",
      headers: {
        "Client-ID": key.clientId,
        Authorization: `Bearer ${key.token}`,
        Accept: "application/json",
      },
      body: query,
    });
    if (response.ok) return (await response.json()) as T[];
    if ((response.status === 429 || response.status >= 500) && attempt < ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      continue;
    }
    throw new Error(`IGDB answered ${response.status} for ${endpoint}`);
  }
}

function* batches<T>(items: T[]): Generator<T[]> {
  for (let i = 0; i < items.length; i += PER_REQUEST) yield items.slice(i, i + PER_REQUEST);
}

/** IGDB's id for each slug it knows. */
async function findGames(key: Key, slugs: string[]): Promise<Map<string, number>> {
  const found = new Map<string, number>();
  for (const batch of batches(slugs)) {
    const games = await ask<{ id: number; slug: string }>(key, "games", gamesQuery(batch));
    for (const game of games) found.set(game.slug, game.id);
  }
  return found;
}

/** One primitive for the given games, as counts. */
async function readCounts(key: Key, type: number, games: number[]): Promise<Map<number, number>> {
  const shares = new Map<number, number>();
  for (const batch of batches(games)) {
    const values = await ask<{ game_id: number; value: number }>(
      key,
      "popularity_primitives",
      valuesQuery(type, batch),
    );
    for (const { game_id, value } of values) shares.set(game_id, value);
  }
  return asCounts(shares);
}

/**
 * Store IGDB's numbers: the games in `numbers` get theirs, every other game gets none (no row,
 * "IGDB does not know it"). With `only`, just those works are written. Returns how many rows
 * changed.
 */
export async function storeIgdb(
  numbers: ReadonlyMap<string, IgdbNumbers>,
  only?: string[],
): Promise<number> {
  const entries = [...numbers];
  const scope = only?.length
    ? sql`and w.wikidata_id in (${sql.join(
        only.map((id) => sql`${id}`),
        sql`, `,
      )})`
    : sql``;
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`create temporary table igdb (work_id text primary key, lists integer not null, visits integer not null) on commit drop`,
    );
    for (let i = 0; i < entries.length; i += 20_000) {
      const batch = entries.slice(i, i + 20_000);
      await tx.execute(sql`
        insert into igdb
        select * from unnest(
          ${sql.param(batch.map(([workId]) => workId))}::text[],
          ${sql.param(batch.map(([, { lists }]) => lists))}::integer[],
          ${sql.param(batch.map(([, { visits }]) => visits))}::integer[]
        )`);
    }
    const changed = await tx.execute(sql`
      with scope as (
        select w.id as work_id from works w where w.kind = 'game' ${scope}
      ), gone as (
        delete from igdb_games g
        using scope s
        where g.work_id = s.work_id and not exists (select 1 from igdb i where i.work_id = g.work_id)
        returning 1
      ), written as (
        insert into igdb_games as g (work_id, lists, visits)
        select i.work_id, i.lists, i.visits from igdb i join scope s on s.work_id = i.work_id
        on conflict (work_id) do update set lists = excluded.lists, visits = excluded.visits
        where g.lists is distinct from excluded.lists or g.visits is distinct from excluded.visits
        returning 1
      )
      select 1 from gone union all select 1 from written`);
    return changed.length;
  });
}

/** Our games and the slugs Wikidata gives for them on IGDB. */
async function slugsOfGames(only?: string[]): Promise<{ workId: string; slug: string }[]> {
  const scope = only?.length
    ? sql`and w.wikidata_id in (${sql.join(
        only.map((id) => sql`${id}`),
        sql`, `,
      )})`
    : sql``;
  const rows = await getDb().execute<{ workId: string; slug: string }>(sql`
    select e.work_id as "workId", e.value as slug
    from work_external_ids e
    join works w on w.id = e.work_id
    where e.source = 'igdb' and w.kind = 'game' ${scope}`);
  return rows.filter((row) => isSlug(row.slug));
}

export async function igdbStage(options: StageOptions): Promise<Counts> {
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    options.log("IGDB_CLIENT_ID and IGDB_CLIENT_SECRET are not set; nothing read");
    return { skipped: "no IGDB key" };
  }
  const db = getDb();
  const ours = await slugsOfGames(options.only);
  const slugs = [...new Set(ours.map((row) => row.slug))];
  options.log(`${slugs.length} games have an IGDB id`);

  const key = await signIn(clientId, clientSecret);
  const games = await findGames(key, slugs);
  const ids = [...games.values()];
  options.log(`${ids.length} of them found on IGDB`);

  const visits = await readCounts(key, VISITS, ids);
  const lists = new Map<number, number>();
  for (const type of Object.values(LISTS)) {
    for (const [game, count] of await readCounts(key, type, ids)) {
      lists.set(game, (lists.get(game) ?? 0) + count);
    }
  }

  // A work with two IGDB pages (a game and its re-release under one Wikidata item) takes the
  // better known of the two.
  const numbers = new Map<string, IgdbNumbers>();
  for (const { workId, slug } of ours) {
    const game = games.get(slug);
    if (game === undefined) continue;
    const kept = numbers.get(workId);
    numbers.set(workId, {
      lists: Math.max(kept?.lists ?? 0, lists.get(game) ?? 0),
      visits: Math.max(kept?.visits ?? 0, visits.get(game) ?? 0),
    });
  }

  if (!options.only?.length) {
    const [{ before }] = await db.execute<{ before: number }>(
      sql`select count(*)::int as before from igdb_games`,
    );
    if (numbers.size < before * MIN_FOUND_SHARE) {
      throw new Error(
        `IGDB knows ${numbers.size} of our games, where ${before} have numbers now; left as it was`,
      );
    }
  }
  const igdbChanged = await storeIgdb(numbers, options.only);
  const scored = await rescore();
  await db.execute(sql`analyze work_popularity, work_search`);
  return {
    withIgdbId: slugs.length,
    foundOnIgdb: numbers.size,
    onLists: [...numbers.values()].filter((game) => game.lists > 0).length,
    igdbChanged,
    ...scored,
  };
}
