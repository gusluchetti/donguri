/**
 * Product numbers for the machine's collector, in the Prometheus text format: who uses the
 * site, how big the libraries and the catalog are, and how the catalog jobs went. Served at
 * /api/metrics, which the site's Caddy file keeps from the public (deploy/caddy/site.caddy).
 * Counts only: nothing here names a person or a title.
 */
import { sql } from "drizzle-orm";
import { lastRuns } from "~/catalog/runs";
import { getDb } from "~/db";
import { entries, importRuns, sessions, users, works } from "~/db/schema";

export interface Sample {
  name: string;
  help: string;
  labels?: Record<string, string>;
  value: number;
}

let counted: { after: string; kinds: Promise<{ kind: string; total: number }[]> } | null = null;

/**
 * Titles by kind. Counting them reads the whole table, and the collector asks all day long, so
 * they are counted again only after another run of the importer, which alone changes them.
 */
function worksByKind(runs: Awaited<ReturnType<typeof lastRuns>>) {
  const after = runs.map((run) => run.id).join();
  if (counted?.after !== after) {
    const kinds = getDb()
      .select({ kind: works.kind, total: sql<number>`count(*)::int` })
      .from(works)
      .groupBy(works.kind);
    counted = { after, kinds: kinds.execute() };
    // A count that failed is not kept.
    counted.kinds.catch(() => {
      counted = null;
    });
  }
  return counted.kinds;
}

const DAY_WINDOWS = [1, 7, 30];
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

export async function productSamples(): Promise<Sample[]> {
  const db = getDb();
  const count = sql<number>`count(*)::int`;
  const within = (column: unknown, days: number) =>
    sql<number>`count(distinct user_id) filter (where ${column} > now() - make_interval(days => ${days}))::int`;
  const joinedWithin = (column: unknown, days: number) =>
    sql<number>`count(*) filter (where ${column} > now() - make_interval(days => ${days}))::int`;

  const [[accounts], [seen], [library], runs, successes] = await Promise.all([
    db
      .select({
        total: count,
        d1: joinedWithin(users.createdAt, 1),
        d7: joinedWithin(users.createdAt, 7),
        d30: joinedWithin(users.createdAt, 30),
      })
      .from(users),
    db
      .select({
        d1: within(sessions.lastSeenAt, 1),
        d7: within(sessions.lastSeenAt, 7),
        d30: within(sessions.lastSeenAt, 30),
      })
      .from(sessions),
    db
      .select({
        total: count,
        d1: within(entries.updatedAt, 1),
        d7: within(entries.updatedAt, 7),
        d30: within(entries.updatedAt, 30),
      })
      .from(entries),
    lastRuns(),
    db
      .select({
        stage: importRuns.stage,
        at: sql<number>`extract(epoch from max(${importRuns.startedAt}))::int`,
      })
      .from(importRuns)
      .where(sql`${importRuns.ok}`)
      .groupBy(importRuns.stage),
  ]);

  const kinds = await worksByKind(runs);

  const perWindow = (name: string, help: string, row: { d1: number; d7: number; d30: number }) =>
    DAY_WINDOWS.map((days) => ({
      name,
      help,
      labels: { days: String(days) },
      value: row[`d${days}` as "d1" | "d7" | "d30"],
    }));

  return [
    { name: "donguri_accounts", help: "Accounts.", value: accounts.total },
    ...perWindow("donguri_new_accounts", "Accounts made in the last N days.", accounts),
    ...perWindow("donguri_active_users", "Signed-in people seen in the last N days.", seen),
    ...perWindow("donguri_tracking_users", "People who changed their library in N days.", library),
    { name: "donguri_library_entries", help: "Library entries.", value: library.total },
    ...kinds.map((row) => ({
      name: "donguri_catalog_works",
      help: "Titles in the catalog, by kind.",
      labels: { kind: row.kind },
      value: row.total,
    })),
    ...runs.flatMap((run) => [
      {
        name: "donguri_catalog_last_run_timestamp_seconds",
        help: "When the latest run of a catalog stage started.",
        labels: { stage: run.stage },
        value: seconds(run.startedAt),
      },
      {
        name: "donguri_catalog_last_run_ok",
        help: "Whether the latest run of a catalog stage succeeded (1) or failed (0).",
        labels: { stage: run.stage },
        value: run.ok ? 1 : 0,
      },
      {
        name: "donguri_catalog_last_run_duration_seconds",
        help: "How long the latest run of a catalog stage took.",
        labels: { stage: run.stage },
        value: run.durationMs / 1000,
      },
    ]),
    ...successes.map((row) => ({
      name: "donguri_catalog_last_success_timestamp_seconds",
      help: "When a catalog stage last succeeded.",
      labels: { stage: row.stage },
      value: row.at,
    })),
  ];
}

/** The Prometheus text format: one HELP and TYPE per name, then its samples. */
export function formatSamples(samples: Sample[]): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const sample of samples) {
    if (!seen.has(sample.name)) {
      seen.add(sample.name);
      lines.push(`# HELP ${sample.name} ${sample.help}`, `# TYPE ${sample.name} gauge`);
    }
    const labels = Object.entries(sample.labels ?? {})
      .map(([key, value]) => `${key}="${value.replace(/[\\"\n]/g, "_")}"`)
      .join(",");
    lines.push(`${sample.name}${labels ? `{${labels}}` : ""} ${sample.value}`);
  }
  return `${lines.join("\n")}\n`;
}
