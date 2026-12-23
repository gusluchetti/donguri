/**
 * TVmaze (https://www.tvmaze.com/api), for series: the seasons and episodes Wikidata does not
 * name. Wikidata wins wherever it has them; `seasonsOf` in works.data.ts decides which is shown.
 *
 *   tvmaze   daily from cron: ask which shows changed, then read ours that are new or changed,
 *            the ones people track first, then the best known. PER_RUN a run, so the first
 *            load of about 36,000 shows takes a week of runs and no run holds up the others
 *
 * TVmaze's terms (read 2026-12-22): CC BY-SA, for any purpose, with a link back where the data
 * shows; at least 20 requests every 10 seconds; no key. Its pictures are not under that license
 * and are never read.
 *
 * Everything of TVmaze's is here and in its two tables. Taking it out is in
 * docs/outside-services.md.
 */
import { and, asc, count, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { tvmazeEpisodes, tvmazeShows } from "~/db/schema";
import { USER_AGENT } from "./api";
import type { Counts, StageOptions } from "./stages";

const API = "https://api.tvmaze.com";
/** 20 requests every 10 seconds, and a little to spare. */
const SPACING_MS = 520;
const ATTEMPTS = 5;
/** About 50 minutes. */
const PER_RUN = 6000;

type Db = ReturnType<typeof getDb>;

export interface TvmazeEpisode {
  season: number;
  number: number;
  title: string | null;
  airDate: string | null;
}

/** An episode as TVmaze gives it: a special has no number, and one not named yet is "TBA". */
interface Listed {
  season: number;
  number: number | null;
  name: string | null;
  airdate: string | null;
}

export function episodesFrom(listed: readonly Listed[]): TvmazeEpisode[] {
  const byPlace = new Map<string, TvmazeEpisode>();
  for (const { season, number, name, airdate } of listed) {
    if (!number || number < 1 || season < 0) continue;
    const place = `${season}.${number}`;
    if (byPlace.has(place)) continue;
    // "Episode 7" says no more than its number does.
    const title = name && !/^(TBA|Episode \d+)$/i.test(name.trim()) ? name.trim() : null;
    byPlace.set(place, { season, number, title, airDate: airdate || null });
  }
  return [...byPlace.values()];
}

let lastAsked = 0;

/** One request, no sooner than SPACING_MS after the last. Null for a show TVmaze does not have. */
async function ask<T>(path: string): Promise<T | null> {
  for (let attempt = 1; ; attempt++) {
    const wait = lastAsked + SPACING_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastAsked = Date.now();
    const response = await fetch(API + path, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    if (response?.ok) return (await response.json()) as T;
    if (response?.status === 404) return null;
    if (attempt < ATTEMPTS && (!response || response.status === 429 || response.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
      continue;
    }
    throw new Error(`TVmaze answered ${response?.status ?? "nothing"} for ${path}`);
  }
}

/** Store what TVmaze lists for a series now, in place of what it listed before. */
export async function storeShow(
  db: Db,
  show: { workWikidataId: string; tvmazeId: number; changed: number },
  episodes: readonly TvmazeEpisode[],
): Promise<void> {
  const { workWikidataId, tvmazeId, changed } = show;
  await db.transaction(async (tx) => {
    // Whether anybody has logged episodes matters once, when the show first arrives: after that
    // what is logged was logged on the seasons shown. A show of one season is a run already.
    const splits = episodes.some(({ season }) => season !== 1);
    await tx
      .insert(tvmazeShows)
      .values({
        ...show,
        asRun: sql`${splits} and exists (
          select 1 from entries e
          where e.wikidata_id = ${workWikidataId}
            and (e.episode_progress > 0 or jsonb_path_exists(e.times, '$[*].episodes.*.*'))
            and not exists (
              select 1 from seasons s where s.series_wikidata_id = ${workWikidataId}
                and coalesce(s.episode_count, s.episode_items) is not null))`,
      })
      .onConflictDoUpdate({ target: tvmazeShows.workWikidataId, set: { tvmazeId, changed } });
    await tx.delete(tvmazeEpisodes).where(eq(tvmazeEpisodes.workWikidataId, workWikidataId));
    for (let at = 0; at < episodes.length; at += 1000) {
      await tx
        .insert(tvmazeEpisodes)
        .values(episodes.slice(at, at + 1000).map((episode) => ({ workWikidataId, ...episode })));
    }
  });
}

/** How many episodes TVmaze lists in each season of a series; empty for one kept as a single run. */
export async function tvmazeSeasons(workWikidataId: string): Promise<Map<number, number>> {
  const rows = await getDb()
    .select({
      season: tvmazeEpisodes.season,
      last: sql<number>`max(${tvmazeEpisodes.number})::int`,
    })
    .from(tvmazeEpisodes)
    .innerJoin(tvmazeShows, eq(tvmazeShows.workWikidataId, tvmazeEpisodes.workWikidataId))
    .where(and(eq(tvmazeEpisodes.workWikidataId, workWikidataId), eq(tvmazeShows.asRun, false)))
    .groupBy(tvmazeEpisodes.season)
    .orderBy(asc(tvmazeEpisodes.season));
  return new Map(rows.map((row) => [row.season, row.last]));
}

export async function tvmazeEpisodesOf(workWikidataId: string, season: number) {
  return getDb()
    .select({
      number: tvmazeEpisodes.number,
      title: tvmazeEpisodes.title,
      airDate: tvmazeEpisodes.airDate,
    })
    .from(tvmazeEpisodes)
    .where(
      and(eq(tvmazeEpisodes.workWikidataId, workWikidataId), eq(tvmazeEpisodes.season, season)),
    )
    .orderBy(asc(tvmazeEpisodes.number));
}

/** Our series with a TVmaze id, the ones to read first at the top. Talk shows and news are not. */
async function ourShows(db: Db, only?: string[]) {
  const scope = only?.length
    ? sql`and w.wikidata_id in (${sql.join(
        only.map((id) => sql`${id}`),
        sql`, `,
      )})`
    : sql``;
  return db.execute<{ id: string; tvmazeId: number; storedId: number | null; changed: number }>(sql`
    select w.wikidata_id as id, min(x.value::int) as "tvmazeId",
           t.tvmaze_id as "storedId", coalesce(t.changed, 0) as changed
    from works w
    join work_external_ids x on x.work_id = w.id and x.source = 'tvmaze' and x.value ~ '^[0-9]{1,9}$'
    left join tvmaze_shows t on t.work_wikidata_id = w.wikidata_id
    where w.kind = 'tv' and coalesce(w.format, '') <> 'program' ${scope}
    group by w.id, t.work_wikidata_id
    order by exists (select 1 from entries e where e.wikidata_id = w.wikidata_id) desc,
             w.sitelinks desc, w.wikidata_id`);
}

export async function tvmazeStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const changes = await ask<Record<string, number>>("/updates/shows");
  if (!changes || Object.keys(changes).length < 1000) {
    throw new Error("TVmaze's list of changed shows is missing or cut short");
  }
  const ours = await ourShows(db, options.only);
  const due = ours.filter(
    ({ tvmazeId, storedId, changed }) =>
      storedId !== tvmazeId || (changes[tvmazeId] ?? 0) > changed,
  );
  const now = due.slice(0, options.limit ?? PER_RUN);
  options.log(`${ours.length} shows have a TVmaze id, ${due.length} to read, ${now.length} now`);
  let episodes = 0;
  let empty = 0;
  for (const [at, { id, tvmazeId }] of now.entries()) {
    const listed = episodesFrom((await ask<Listed[]>(`/shows/${tvmazeId}/episodes`)) ?? []);
    await storeShow(db, { workWikidataId: id, tvmazeId, changed: changes[tvmazeId] ?? 0 }, listed);
    episodes += listed.length;
    if (listed.length === 0) empty++;
    if ((at + 1) % 500 === 0) options.log(`  ${at + 1} shows read, ${episodes} episodes`);
  }
  // A series that left the catalog takes its episodes with it.
  await db.execute(sql`
    delete from tvmaze_shows t
    where not exists (select 1 from works w where w.wikidata_id = t.work_wikidata_id)`);
  const [{ stored }] = await db.select({ stored: count() }).from(tvmazeShows);
  return { read: now.length, left: due.length - now.length, episodes, empty, stored };
}
