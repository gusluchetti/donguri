/**
 * Catalog importer.
 *
 *   bun run catalog <stage> [--only Q123,Q456] [--types Q1,Q2] [--limit N] [--resume] [--since DATE] [--force]
 *
 * Filling a catalog: select, fetch, dump, classify, load, seed (load the checked-in fixture
 * catalog). Chains: all (fetch → classify → load) and bootstrap (dump → classify → load).
 * Keeping it current: update (changes since the last run), reconcile (deletions and merges),
 * refresh (read every stored work again, after the importer starts keeping something new;
 * with --only, just those works, after a rule changes for a few; with --types, every item of
 * those Wikidata types, after they join rules.ts),
 * names (names of the people, places, subjects and companies works point at),
 * summaries (the opening of each work's Wikipedia article, in English and in Portuguese),
 * episodes (per-season episode counts, and episode names, numbers and air dates, from
 * Wikidata's episode items; also run by update and reconcile),
 * popularity (page views from QRank when it has a newer file, then every work scored again;
 * --force reads the file again),
 * words (every work's search words written again, after search starts reading something new).
 * igdb (for games, how many lists on IGDB.com each is on, then every work scored again; does
 * nothing without IGDB_CLIENT_ID and IGDB_CLIENT_SECRET).
 * tvmaze (the seasons and episodes TVmaze lists for series, new and changed ones only).
 * pictures (our own copies of the openly licensed posters and covers on Wikimedia Commons).
 * report (an email about the updates since the last report; does nothing without
 * RESEND_API_KEY, REPORT_FROM and REPORT_TO).
 * status prints the last run of each stage.
 * changes prints what the updates of the last day changed: how many titles per field, then the
 * best-known titles (--limit, 20) value by value; from another moment with --since, and one
 * title's whole history with --only.
 */
import { sql } from "drizzle-orm";
import { getDb } from "~/db";
import {
  changedFields,
  changedTitles,
  countChangedTitles,
  describeChange,
  describeChanges,
  titleHistory,
} from "./changes";
import { dumpStage } from "./dump";
import { feedsStage } from "./feed";
import { paths } from "./files";
import { igdbStage } from "./igdb";
import { loadStage } from "./load";
import { picturesStage } from "./pictures";
import { popularityStage } from "./popularity";
import { reportStage } from "./report";
import { failureReason, lastRuns, recordRun } from "./runs";
import { refreshSearchWords } from "./search-words";
import { type Counts, classifyStage, fetchStage, type StageOptions, select } from "./stages";
import { summariesStage } from "./summaries";
import { tvmazeStage } from "./tvmaze";
import {
  episodesStage,
  namesStage,
  reconcileStage,
  refreshStage,
  seedEpisodes,
  updateStage,
} from "./update";

/** This is a command-line tool: its output is the product, not logging. */
const out = (line: string) => process.stdout.write(`${line}\n`);

const STAGES: Record<string, (options: StageOptions) => Promise<Counts>> = {
  select,
  fetch: fetchStage,
  dump: dumpStage,
  classify: classifyStage,
  load: (options) => loadStage(options),
  seed: async (options) => ({
    ...(await loadStage(options, paths.seedWorks)),
    ...(await seedEpisodes(options)),
  }),
  update: updateStage,
  reconcile: reconcileStage,
  refresh: refreshStage,
  names: namesStage,
  summaries: summariesStage,
  episodes: (options) => episodesStage(options),
  popularity: popularityStage,
  feeds: feedsStage,
  igdb: igdbStage,
  tvmaze: tvmazeStage,
  pictures: picturesStage,
  report: (options) => reportStage(options),
  words: async () => {
    await refreshSearchWords(getDb(), "all");
    await getDb().execute(sql`analyze work_search_words`);
    return {};
  },
};
const CHAINS: Record<string, string[]> = {
  all: ["fetch", "classify", "load", "popularity", "igdb", "episodes", "names", "summaries"],
  bootstrap: ["dump", "classify", "load", "popularity", "igdb", "episodes", "names", "summaries"],
};

function parseArgs(argv: string[]) {
  const [stage, ...rest] = argv;
  const value = (flag: string) => {
    const i = rest.indexOf(flag);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const list = (flag: string) =>
    value(flag)
      ?.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  const limit = value("--limit");
  return {
    stage,
    only: list("--only"),
    types: list("--types"),
    limit: limit ? Number.parseInt(limit, 10) : undefined,
    resume: rest.includes("--resume"),
    since: value("--since"),
    force: rest.includes("--force"),
  };
}

async function status(): Promise<void> {
  const runs = await lastRuns();
  if (runs.length === 0) out("no runs recorded yet");
  for (const run of runs) {
    const seconds = (run.durationMs / 1000).toFixed(1);
    out(
      `${run.stage.padEnd(9)} ${run.ok ? "ok    " : "FAILED"} ${run.startedAt.toISOString()}  ${seconds}s`,
    );
    out(`          ${JSON.stringify(run.counts)}`);
    if (run.error) out(`          ${run.error}`);
  }
}

async function changes({ only, since, limit }: ReturnType<typeof parseArgs>): Promise<void> {
  if (only) {
    for (const id of only) {
      const history = await titleHistory(id);
      out(`${id}: ${history.length} changes`);
      for (const change of history) {
        out(
          `  ${change.at.toISOString().slice(0, 16).replace("T", " ")}  ${describeChange(change)}`,
        );
      }
    }
    return;
  }
  const from = since ? new Date(since) : new Date(Date.now() - 86_400_000);
  if (Number.isNaN(from.getTime())) throw new Error(`not a date: ${since}`);
  out(`${await countChangedTitles(from)} titles changed since ${from.toISOString()}`);
  for (const { field, titles } of await changedFields(from)) {
    out(`${String(titles).padStart(8)}  ${field.replaceAll("_", " ")}`);
  }
  for (const title of await changedTitles(from, limit ?? 20)) {
    out(`\n${title.title} (${title.type}, ${title.year ?? "no date"}) ${title.wikidataId}`);
    for (const line of describeChanges(title.changes)) out(`  ${line}`);
  }
}

async function runStage(name: string, options: StageOptions): Promise<void> {
  const startedAt = new Date();
  const record = async (ok: boolean, counts: Counts, error?: string) => {
    // Trace runs are for looking, not for the history.
    if (options.only) return;
    const durationMs = Date.now() - startedAt.getTime();
    const saved = await recordRun({ stage: name, startedAt, durationMs, ok, counts, error });
    if (!saved) out(`[${name}] (run not recorded: no database)`);
  };
  try {
    const counts = await STAGES[name](options);
    await record(true, counts);
    out(`[${name}] ${JSON.stringify(counts)}`);
  } catch (error) {
    await record(false, {}, failureReason(error));
    throw error;
  }
}

const args = parseArgs(process.argv.slice(2));
const { stage, only, types, limit, resume, since, force } = args;
if (stage === "status") {
  await status();
  process.exit(0);
} else if (stage === "changes") {
  await changes(args);
  process.exit(0);
} else if (stage && (STAGES[stage] || CHAINS[stage])) {
  const log = (message: string) => out(`[${stage}] ${message}`);
  for (const name of CHAINS[stage] ?? [stage]) {
    await runStage(name, { only, types, limit, resume, since, force, log });
  }
  process.exit(0);
} else {
  process.stderr.write(
    `usage: bun run catalog <${[...Object.keys(STAGES), ...Object.keys(CHAINS), "status", "changes"].join("|")}> [--only Q1,Q2] [--limit N] [--resume] [--since DATE] [--force]\n`,
  );
  process.exit(1);
}
