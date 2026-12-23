/**
 * Search benchmark and gate. Runs a fixed list of realistic queries against whichever database
 * DATABASE_URL points at and checks three things:
 *
 *   1. Time: the 95th percentile of all runs, and every query's own median, stay under
 *      BENCH_BUDGET_MS (default 50). Medians shrug off a noisy machine; a query that is slow
 *      every time does not hide behind fast ones.
 *   2. Work: no search reads more than BENCH_MAX_BUFFERS 8 kB pages (default 8000). This comes
 *      from the query plan, so it is the same on a laptop and on a busy CI runner.
 *   3. Shape: no search scans the whole search table.
 *
 * Checks 2 and 3 only mean something at full size, so they apply from 100,000 search terms up.
 * BENCH_MIN_TERMS makes a too-small catalog a failure instead of an easy pass (CI sets it).
 *
 *   bun run bench:search      # dev database: timing only
 *   bun run bench             # builds a full-size made-up catalog, then runs every check
 *   BENCH_EXPLAIN="the" bun run bench:search   # also print the plans of one query
 */
import { type SQL, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { searchWorkIds } from "~/features/works/works.search";

const QUERIES = [
  // Type-ahead: the same title as it is being typed.
  "t", "th", "the", "the g", "the god", "the godfa", "the godfather",
  "s", "st", "sta", "star", "star w", "star wars",
  // Exact titles.
  "inception", "titanic", "spirited away", "parasite", "the legend of zelda", "breaking bad",
  // Typos.
  "incepton", "pulp fictoin", "godfahter", "spirted away", "intersteller", "shawshank redemtion",
  // Words from the middle of a title.
  "rings", "redemption", "samurai", "chihiro", "wild hunt",
  // Other scripts and accents.
  "千と千尋", "千と千尋の神隠し", "기생충", "amelie", "amélie", "léon", "進撃の巨人", "ドラゴンボール",
  // Very common words: the widest scans.
  "love", "man", "the last", "a", "i", "2",
  // Abbreviations: matched only in full, against the shorthand rows.
  "lotr", "gta", "cs", "ow", "got", "bb", "ff7", "gta v",
  // Nothing matches.
  "zzxqj", "qwertyuiop asdf",
];

/** As many as the box under the search field asks for, and as many as a page of results. */
const CASES = [5, 50].flatMap((limit) => QUERIES.map((query) => ({ query, limit })));

const RUNS = 15;
const FULL_SIZE_TERMS = 100_000;
const env = (name: string, fallback: number) => Number.parseFloat(process.env[name] ?? "") || fallback;
const budgetMs = env("BENCH_BUDGET_MS", 50);
const maxBuffers = env("BENCH_MAX_BUFFERS", 8000);
const minTerms = env("BENCH_MIN_TERMS", 0);
const explainQuery = process.env.BENCH_EXPLAIN;

const out = (line: string) => process.stdout.write(`${line}\n`);
const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

interface PlanNode {
  "Node Type": string;
  "Relation Name"?: string;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Plans?: PlanNode[];
}

const db = getDb();

/** Pages read and whether the search table was scanned whole, for one statement. */
async function inspect(statement: SQL): Promise<{ buffers: number; fullScan: boolean; text?: string }> {
  const [row] = await db.execute<{ "QUERY PLAN": [{ Plan: PlanNode }] }>(
    sql`explain (analyze, buffers, format json) ${statement}`,
  );
  const root = row["QUERY PLAN"][0].Plan;
  const scansAll = (node: PlanNode): boolean =>
    (node["Node Type"] === "Seq Scan" && ["work_search", "work_search_words"].includes(node["Relation Name"] as string)) ||
    (node.Plans ?? []).some(scansAll);
  let text: string | undefined;
  if (explainQuery !== undefined) {
    const lines = await db.execute<{ "QUERY PLAN": string }>(
      sql`explain (analyze, buffers) ${statement}`,
    );
    text = lines.map((line) => line["QUERY PLAN"]).join("\n");
  }
  return {
    buffers: (root["Shared Hit Blocks"] ?? 0) + (root["Shared Read Blocks"] ?? 0),
    fullScan: scansAll(root),
    text,
  };
}

const [{ works, terms }] = await db.execute<{ works: number; terms: number }>(
  sql`select (select count(*)::int from works) as works, (select count(*)::int from work_search) as terms`,
);
const fullSize = terms >= FULL_SIZE_TERMS;
out(
  `${works.toLocaleString("en")} works, ${terms.toLocaleString("en")} search terms; ${RUNS} runs per query\n`,
);

// Warm the connection and the cache so the first query isn't measuring startup.
for (const { query, limit } of CASES) await searchWorkIds(db, query, { limit });

const all: number[] = [];
const rows: {
  query: string;
  limit: number;
  hits: number;
  p50: number;
  p95: number;
  buffers: number;
  fullScan: boolean;
}[] = [];
for (const { query, limit } of CASES) {
  const times: number[] = [];
  let hits = 0;
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now();
    hits = (await searchWorkIds(db, query, { limit })).length;
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  all.push(...times);

  // Once more, collecting the statements it runs, to look at their plans.
  const statements: { step: string; statement: SQL }[] = [];
  await searchWorkIds(db, query, { limit }, (step, statement) => statements.push({ step, statement }));
  let buffers = 0;
  let fullScan = false;
  for (const { step, statement } of statements) {
    const plan = await inspect(statement);
    buffers += plan.buffers;
    fullScan ||= plan.fullScan;
    if (explainQuery === query) out(`--- "${query}" ${step} step\n${plan.text}\n`);
  }
  rows.push({
    query,
    limit,
    hits,
    p50: percentile(times, 0.5),
    p95: percentile(times, 0.95),
    buffers,
    fullScan,
  });
}

out(
  `${"query".padEnd(24)} ${"of".padStart(3)} ${"hits".padStart(4)} ${"p50 ms".padStart(8)} ${"p95 ms".padStart(8)} ${"pages".padStart(7)}`,
);
for (const row of rows) {
  out(
    `${row.query.padEnd(24)} ${String(row.limit).padStart(3)} ${String(row.hits).padStart(4)} ${row.p50.toFixed(1).padStart(8)} ${row.p95.toFixed(1).padStart(8)} ${String(row.buffers).padStart(7)}${row.fullScan ? "  full scan" : ""}`,
  );
}
all.sort((a, b) => a - b);
const p95 = percentile(all, 0.95);
out(
  `\nall queries: p50 ${percentile(all, 0.5).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${all[all.length - 1].toFixed(1)} ms`,
);

const failures: string[] = [];
if (terms < minTerms) {
  failures.push(`catalog too small to judge: ${terms} search terms, need ${minTerms}`);
}
if (p95 > budgetMs) failures.push(`p95 of all runs is ${p95.toFixed(1)} ms (budget ${budgetMs} ms)`);
for (const row of rows) {
  if (row.p50 > budgetMs) {
    failures.push(`"${row.query}" (${row.limit}) takes ${row.p50.toFixed(1)} ms every time (budget ${budgetMs} ms)`);
  }
  if (fullSize && row.buffers > maxBuffers) {
    failures.push(`"${row.query}" (${row.limit}) reads ${row.buffers} pages (budget ${maxBuffers})`);
  }
  if (fullSize && row.fullScan) failures.push(`"${row.query}" (${row.limit}) scans the whole search table`);
}
if (!fullSize) out("(catalog under 100,000 terms: page and scan checks skipped)");

if (failures.length === 0) {
  out(`PASS: time under ${budgetMs} ms${fullSize ? `, pages under ${maxBuffers}, no full scans` : ""}`);
  process.exit(0);
}
out(`FAIL:\n${failures.map((failure) => `  - ${failure}`).join("\n")}`);
process.exit(1);
