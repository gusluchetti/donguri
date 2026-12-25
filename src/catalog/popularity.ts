/**
 * How well known each work is: one score from several signals, kept current without anyone
 * running anything by hand.
 *
 *   popularity   daily from cron: ask QRank whether it has a newer file (it publishes one a
 *                week); if so, take the page views of our works from it; then score again.
 *                Works added since the file was read have no views yet, so on a day with new
 *                works the kept file is read again: nothing is downloaded twice
 *   rescore      at the end of every stage that writes works (see `finish` in load.ts), so a
 *                new work, or one whose sitelinks changed, is scored within the same run
 *
 * The score is 0 to 1: the share of its kind a work outranks. Each signal is put on a log
 * scale from 0 to 1 within the kind (a work with ten times the views is a step up, not ten
 * times as far up), the signals are added by their shares, and works are ranked by the sum.
 * Works the sum cannot tell apart are ordered by how many outside catalogs list them. Works of
 * different kinds at the same place in their kinds (the first of each, above all) are told
 * apart by views, so the list of every kind does not open with whichever has the lowest id.
 *
 * A lift is a signal from a narrower crowd (see LIFTS): it can raise a work toward what that
 * crowd says and never lowers it. Works the lifted sum still cannot tell apart are ordered by
 * each lift's tie-breaker, then by outside catalogs as above.
 *
 * To add a signal of our own: a column on `work_popularity`, a line in SIGNALS, and a stage that
 * fills the column and ends with `rescore()`. A signal from an outside service is a lift with a
 * table of its own, so the service can be taken out by deleting its line here and dropping its
 * table (docs/outside-services.md).
 *
 * Search and the browse lists read stored numbers through indexes, so nothing here runs when a
 * person searches.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns, WORK_KINDS, type WorkKind, works } from "~/db/schema";
import { paths } from "./files";
import type { Counts, StageOptions } from "./stages";

interface Signal {
  /** A number per work, larger for better known. `w` is works, `p` is work_popularity. */
  value: SQL;
  /**
   * Its share for each kind. The shares of a kind add up to 1 across SIGNALS; a lift's share is
   * how far it may move a work, from 0 (not at all) to 1 (all the way to its own scale).
   */
  share: Record<WorkKind, number>;
}

/**
 * Sitelinks stop counting here. Past this many language editions a work is known everywhere,
 * and the count beyond it no longer follows how well known the work is: uncapped, Madagascar
 * (170 editions, 891st film by views) stood 17th among films, and The Simpsons above Stranger
 * Things (measured on dev, 2026-12-16).
 */
export const SITELINKS_FULL = 100;

/**
 * Views say what people look up now, so they lift this year's releases; sitelinks say how
 * widely a work has been written about, so they hold the classics up. At 60:40 the top of
 * each kind is a mix of both (measured on the full catalog, 2026-12-15).
 */
const everyKind = (share: number) =>
  Object.fromEntries(WORK_KINDS.map((kind) => [kind, share])) as Record<WorkKind, number>;

/**
 * A signal kept in a table of its own, one row per work, joined under the lift's name. With no
 * lifts at all the score is the sum of SIGNALS.
 */
interface Lift extends Signal {
  table: string;
  /** Orders works the lifted sum cannot tell apart, larger first. */
  tieBreak: SQL;
}

export const SIGNALS: Record<string, Signal> = {
  views: { value: sql`coalesce(p.views, 0)`, share: everyKind(0.6) },
  sitelinks: {
    value: sql`least(w.sitelinks, ${sql.raw(String(SITELINKS_FULL))})`,
    share: everyKind(0.4),
  },
};

/**
 * IGDB's lists are kept by people who play on PC and consoles. Added in as a third signal they
 * pulled down every game that crowd passes by: at a 40% share Wordle went from 6th to 407th and
 * Pong from 75th to 599th. As a lift they move a game `share` of the way from its sum above to
 * its place on IGDB's scale, and only upward: Wordle is 10th, Hollow Knight goes from 86th to
 * 21st, and the games with no Wikipedia page, three in four, get an order at all (BioShock
 * Remastered from about 44,000th to 6,400th). Measured on the dev copy, 2026-12-16.
 */
export const LIFTS: Record<string, Lift> = {
  igdb: {
    table: "igdb_games",
    value: sql`coalesce(igdb.lists, 0)`,
    tieBreak: sql`coalesce(igdb.visits, 0)`,
    share: { ...everyKind(0), game: 0.75 },
  },
};

/**
 * A stored score is replaced when the work's share-above (1 - score) has changed by more than
 * this fraction: one place for a work near 50th, twenty places near 1,000th. Most scores drift
 * by a hair every week as others move around them; writing each of those would rewrite 1.7 of
 * the 2.2 million search rows weekly, where this writes some 26,000 (measured between the
 * QRank files of 2026-12-06 and 2026-12-13).
 */
export const MOVED = 0.02;

/**
 * What sets apart works of different kinds whose scores are equal: far less than one place in
 * the largest kind, and nothing once search has rounded it.
 */
const TIE_STEP = 1e-12;

/** `work_search.rank` is a whole number; this many steps tell apart every place in a kind. */
const RANK_STEPS = 1_000_000_000;
/** A score as search stores it. A work not scored yet sorts last. */
export const searchRank = (score: number | null | undefined): number =>
  Math.round((score ?? 0) * RANK_STEPS);
const searchRankSql = sql`round(coalesce(p.score, 0) * ${sql.raw(String(RANK_STEPS))})::integer`;

const shareOf = (share: Record<WorkKind, number>, kind: SQL = sql`kind`): SQL =>
  sql`(case ${kind} ${sql.join(
    WORK_KINDS.map((kind) => sql`when ${kind} then ${sql.raw(String(share[kind]))}`),
    sql` `,
  )} else 0 end)`;

/**
 * The works a work is ranked among: its kind, with manga apart from other comics, or the many
 * well-known manga would push every comic down.
 */
const RANKED_AMONG = sql`case when w.type = 'manga' then w.type else w.kind end`;

/** A value on a log scale from 0 to 1 among those. */
const scaled = (value: SQL): SQL =>
  sql`coalesce(ln(1 + ${value}) / nullif(ln(1 + max(${value}) over (partition by ${RANKED_AMONG})), 0), 0)`;

/** The signals of every work: the sum of SIGNALS as `base`, and each lift on its own scale. */
function signals(): SQL {
  const base = sql.join(
    Object.values(SIGNALS).map(
      ({ value, share }) => sql`${shareOf(share, sql`w.kind`)} * ${scaled(value)}`,
    ),
    sql` + `,
  );
  const lifts = Object.entries(LIFTS).flatMap(([name, { value, tieBreak }]) => [
    sql`${scaled(value)} as ${sql.raw(`lift_${name}`)}`,
    sql`${tieBreak} as ${sql.raw(`tie_${name}`)}`,
  ]);
  const joins = Object.entries(LIFTS).map(
    ([name, { table }]) =>
      sql`left join ${sql.raw(table)} ${sql.raw(name)} on ${sql.raw(name)}.work_id = w.id`,
  );
  return sql`
    select w.id, w.kind, ${RANKED_AMONG} as among, coalesce(p.views, 0) as views,
           (select count(*) from work_external_ids e where e.work_id = w.id) as outside_ids,
           ${sql.join([sql`${base} as base`, ...lifts], sql`, `)}
    from works w
    left join work_popularity p on p.work_id = w.id
    ${sql.join(joins, sql` `)}`;
}

/** The lifts' tie-breakers as a list of columns, each followed by a comma. */
const ties = (): SQL =>
  sql.raw(
    Object.keys(LIFTS)
      .map((name) => `tie_${name}, `)
      .join(""),
  );

/** `base`, raised by each lift its share of the way to where the lift puts the work. */
function blend(): SQL {
  const raised = Object.entries(LIFTS).map(
    ([name, { share }]) => sql`${shareOf(share)} * greatest(0, ${sql.raw(`lift_${name}`)} - base)`,
  );
  return sql.join([sql`base`, ...raised], sql` + `);
}

/**
 * Score every work from the signals as they stand, store the scores that moved, and give
 * search the new numbers. Every search row is compared with its work's score, whichever scores
 * moved, so the two cannot stay out of step whatever wrote them last.
 */
export async function rescore(): Promise<Counts> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`
      create temporary table scored on commit drop as
      select work_id,
             greatest(0, placed - ${sql.raw(String(TIE_STEP))}
               * (row_number() over (partition by placed order by views desc, work_id) - 1)) as score
      from (
        select id as work_id, views,
               percent_rank() over (
                 partition by among order by blend, ${ties()} outside_ids, id
               ) as placed
        from (
          select id, among, views, ${ties()} outside_ids, ${blend()} as blend
          from (${signals()}) signals
        ) blended
      ) ranked`);
    const moved = await tx.execute(sql`
      with stored as (
        insert into work_popularity as p (work_id, score, type, genres)
        select s.work_id, s.score, w.type, w.genres
        from scored s join works w on w.id = s.work_id
        where not exists (select 1 from work_popularity p where p.work_id = s.work_id)
        returning 1
      ), replaced as (
        update work_popularity p set score = s.score
        from scored s
        where s.work_id = p.work_id
          and (p.score is null
            or abs(s.score - p.score) > ${sql.raw(String(MOVED))} * (1 - greatest(s.score, p.score)))
        returning 1
      )
      select 1 from stored union all select 1 from replaced`);
    // The lists read the year, the type and the genres from beside the score.
    await tx.execute(sql`
      update work_popularity p
      set year = extract(year from w.release_date), type = w.type, genres = w.genres
      from works w
      where w.id = p.work_id
        and (p.year is distinct from extract(year from w.release_date)
          or p.type <> w.type or p.genres <> w.genres)`);
    const [{ searchRows }] = await tx.execute<{ searchRows: number }>(sql`
      with written as (
        update work_search s set rank = ${searchRankSql}
        from work_popularity p
        where p.work_id = s.work_id and s.rank <> ${searchRankSql}
        returning 1
      )
      select count(*)::int as "searchRows" from written`);
    await tx.execute(sql`
      update work_search_words s set rank = ${searchRankSql}
      from work_popularity p
      where p.work_id = s.work_id and s.rank <> ${searchRankSql}`);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(works);
    return { scored: total, scoresMoved: moved.length, searchRows };
  });
}

// ── QRank ───────────────────────────────────────────────────────────────────

/**
 * QRank (https://qrank.toolforge.org, CC0): for every Wikidata item, the page views of its
 * pages on all Wikimedia projects over the 52 most recent complete weeks. A new file comes
 * out once a week; `datapackage.json` names it, with its checksum.
 */
const QRANK = "https://qrank.toolforge.org/download/";
const USER_AGENT = "donguri-import-bot/2.0 (https://donguri.app)";
/** A file that knows this much fewer of our works than the last one did is a bad file. */
export const MIN_VIEWS_SHARE = 0.5;

export interface QrankFile {
  version: string;
  url: string;
  sha256: string;
}

export async function latestQrank(): Promise<QrankFile> {
  const response = await fetch(`${QRANK}datapackage.json`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`QRank answered ${response.status} for datapackage.json`);
  const described = (await response.json()) as {
    version?: string;
    resources?: { name: string; path: string; hash?: string }[];
  };
  const file = described.resources?.find((resource) => resource.name === "qrank");
  const sha256 = file?.hash?.match(/^sha256:([0-9a-f]{64})$/)?.[1];
  if (!described.version || !file || !sha256) {
    throw new Error("QRank's datapackage.json does not name a ranking file with a checksum");
  }
  return { version: described.version, url: new URL(file.path, QRANK).href, sha256 };
}

/** Download to `path`, and refuse a file that is not the one QRank described. */
async function download(file: QrankFile, path: string): Promise<void> {
  const response = await fetch(file.url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok || !response.body) throw new Error(`QRank answered ${response.status}`);
  await mkdir(dirname(path), { recursive: true });
  const hash = createHash("sha256");
  await pipeline(
    Readable.fromWeb(response.body as never),
    async function* (chunks: AsyncIterable<Buffer>) {
      for await (const chunk of chunks) {
        hash.update(chunk);
        yield chunk;
      }
    },
    createWriteStream(path),
  );
  if (hash.digest("hex") !== file.sha256) {
    rmSync(path, { force: true });
    throw new Error("the QRank file does not match its checksum");
  }
}

/** Whether the file kept at `path` is the one QRank describes. */
async function holds(path: string, sha256: string): Promise<boolean> {
  if (!existsSync(path)) return false;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex") === sha256;
}

/**
 * The views of the wanted items, read from a gzipped "Entity,QRank" file a line at a time: the
 * file lists 34 million items and never has to fit in memory.
 */
export async function readViews(
  path: string,
  wanted: ReadonlySet<string>,
): Promise<{ views: Map<string, number>; items: number }> {
  const lines = createInterface({
    input: createReadStream(path).pipe(createGunzip()),
    crlfDelay: Infinity,
  });
  const views = new Map<string, number>();
  let items = 0;
  let first = true;
  for await (const line of lines) {
    if (first) {
      first = false;
      if (line.trim() !== "Entity,QRank") {
        throw new Error(`not a QRank file: it starts with "${line.slice(0, 40)}"`);
      }
      continue;
    }
    items++;
    const comma = line.indexOf(",");
    const id = line.slice(0, comma);
    if (!wanted.has(id)) continue;
    const count = Number(line.slice(comma + 1));
    if (Number.isSafeInteger(count) && count > 0) views.set(id, count);
  }
  return { views, items };
}

/**
 * Store the views of every work: those in `views` get their number, the rest get 0. Returns
 * how many rows changed.
 */
export async function storeViews(views: ReadonlyMap<string, number>): Promise<number> {
  const entries = [...views];
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`create temporary table qrank (wikidata_id text primary key, views bigint not null) on commit drop`,
    );
    for (let i = 0; i < entries.length; i += 20_000) {
      const batch = entries.slice(i, i + 20_000);
      await tx.execute(sql`
        insert into qrank
        select * from unnest(
          ${sql.param(batch.map(([id]) => id))}::text[],
          ${sql.param(batch.map(([, count]) => count))}::bigint[]
        )`);
    }
    const changed = await tx.execute(sql`
      with known as (
        select w.id as work_id, coalesce(q.views, 0) as views, w.type
        from works w left join qrank q on q.wikidata_id = w.wikidata_id
      ), added as (
        insert into work_popularity as p (work_id, views, type)
        select k.work_id, k.views, k.type from known k
        where not exists (select 1 from work_popularity p where p.work_id = k.work_id)
        returning 1
      ), replaced as (
        update work_popularity p set views = k.views
        from known k
        where k.work_id = p.work_id and p.views <> k.views
        returning 1
      )
      select 1 from added union all select 1 from replaced`);
    return changed.length;
  });
}

/**
 * How many works were added after `at`. A work added since the views were read has none, however
 * well known it is: Teamfight Tactics entered with 0 where the file said 134,295, and stood
 * under a game with 5,992 for its own abbreviation (2026-12-16).
 */
export async function worksAddedSince(at: Date): Promise<number> {
  const [{ added }] = await getDb().execute<{ added: number }>(
    sql`select count(*)::int as added from works where created_at > ${at.toISOString()}::timestamp`,
  );
  return added;
}

/** The QRank file whose views are stored and when it was read, or null when none has been. */
async function storedQrank(): Promise<{ version: string; at: Date } | null> {
  const [run] = await getDb()
    .select({ counts: importRuns.counts, at: importRuns.startedAt })
    .from(importRuns)
    .where(
      and(
        eq(importRuns.stage, "popularity"),
        eq(importRuns.ok, true),
        sql`jsonb_exists(${importRuns.counts}, 'qrankLoaded')`,
      ),
    )
    .orderBy(desc(importRuns.startedAt))
    .limit(1);
  const version = run?.counts?.qrankLoaded;
  return run && typeof version === "string" ? { version, at: run.at } : null;
}

export async function popularityStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const latest = await latestQrank();
  const stored = await storedQrank();
  const current = stored?.version === latest.version;
  const added = stored && current ? await worksAddedSince(stored.at) : 0;
  let loaded: Counts = {};
  if (current && added === 0 && !options.force) {
    options.log(`QRank ${latest.version} is already loaded`);
  } else {
    // The file is kept after it is read (126 MB), for the days that only bring new works.
    if (await holds(paths.qrank, latest.sha256)) {
      options.log(
        `QRank ${latest.version}: works added since it was read: ${added}; reading it again`,
      );
    } else {
      options.log(`QRank ${latest.version} (stored: ${stored?.version ?? "none"}); downloading`);
      await download(latest, paths.qrank);
    }
    const known = await db.select({ wikidataId: works.wikidataId }).from(works);
    const { views, items } = await readViews(
      paths.qrank,
      new Set(known.map((work) => work.wikidataId)),
    );
    const [{ before }] = await db.execute<{ before: number }>(
      sql`select count(*)::int as before from work_popularity where views > 0`,
    );
    if (views.size < before * MIN_VIEWS_SHARE) {
      throw new Error(
        `the QRank file knows ${views.size} of our works, where ${before} have views now; left as it was`,
      );
    }
    const viewsChanged = await storeViews(views);
    // Recorded under its own key, so a run that only scored again does not hide it.
    loaded = {
      qrankLoaded: latest.version,
      qrankItems: items,
      withViews: views.size,
      viewsChanged,
      worksAdded: added,
    };
  }
  const scored = await rescore();
  await db.execute(sql`analyze work_popularity, work_search, work_search_words`);
  return { qrank: latest.version, ...loaded, ...scored };
}
