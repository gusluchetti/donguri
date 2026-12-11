/**
 * Search benchmark: runs a fixed list of realistic queries against whichever database
 * DATABASE_URL points at and fails when the 95th percentile exceeds the budget.
 *
 *   bun run bench:search                 # dev database
 *   BENCH_BUDGET_MS=50 bun run bench:search
 */
import { sql } from "drizzle-orm";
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
  // Nothing matches.
  "zzxqj", "qwertyuiop asdf",
];

const RUNS = 15;
const budget = Number.parseFloat(process.env.BENCH_BUDGET_MS ?? "50");
const out = (line: string) => process.stdout.write(`${line}\n`);
const percentile = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

const db = getDb();
const [{ works, terms }] = await db.execute<{ works: number; terms: number }>(
  sql`select (select count(*)::int from works) as works, (select count(*)::int from work_search) as terms`,
);
out(`${works.toLocaleString("en")} works, ${terms.toLocaleString("en")} search terms; ${RUNS} runs per query\n`);

// Warm the connection and the cache so the first query isn't measuring startup.
for (const query of QUERIES) await searchWorkIds(db, query);

const all: number[] = [];
const rows: { query: string; hits: number; p50: number; p95: number }[] = [];
for (const query of QUERIES) {
  const times: number[] = [];
  let hits = 0;
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now();
    hits = (await searchWorkIds(db, query)).length;
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  all.push(...times);
  rows.push({ query, hits, p50: percentile(times, 0.5), p95: percentile(times, 0.95) });
}

out(`${"query".padEnd(24)} ${"hits".padStart(4)} ${"p50 ms".padStart(8)} ${"p95 ms".padStart(8)}`);
for (const row of rows) {
  out(
    `${row.query.padEnd(24)} ${String(row.hits).padStart(4)} ${row.p50.toFixed(1).padStart(8)} ${row.p95.toFixed(1).padStart(8)}`,
  );
}
all.sort((a, b) => a - b);
const p95 = percentile(all, 0.95);
out(
  `\nall queries: p50 ${percentile(all, 0.5).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${all[all.length - 1].toFixed(1)} ms (budget: p95 under ${budget} ms)`,
);
process.exit(p95 <= budget ? 0 : 1);
