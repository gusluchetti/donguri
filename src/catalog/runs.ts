/** Run history of the importer, kept in the database so monitoring can read it. */
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns, works } from "~/db/schema";
import type { Counts } from "./stages";

export interface RunRecord {
  stage: string;
  startedAt: Date;
  durationMs: number;
  ok: boolean;
  counts: Counts;
  error?: string;
}

/**
 * Why a run failed, short enough to read. A failed database write names its whole statement,
 * values and all (over 100,000 characters for a batch), so there only the cause is told.
 */
export function failureReason(error: unknown): string {
  const parts: string[] = [];
  for (let at = error; at; at = at instanceof Error ? at.cause : null) {
    const message = at instanceof Error ? at.message : String(at);
    if (!(message.startsWith("Failed query:") && at instanceof Error && at.cause)) {
      parts.push(message);
    }
  }
  return parts.join(": ").slice(0, 500);
}

/**
 * Best effort: the file stages also run where there is no database (building fixtures), and a
 * missing history row must not fail an import that otherwise worked.
 */
export async function recordRun(run: RunRecord): Promise<boolean> {
  try {
    await getDb().insert(importRuns).values(run);
    return true;
  } catch {
    return false;
  }
}

/** The most recent run of every stage. */
export async function lastRuns(): Promise<(typeof importRuns.$inferSelect)[]> {
  return getDb()
    .selectDistinctOn([importRuns.stage])
    .from(importRuns)
    .orderBy(importRuns.stage, desc(importRuns.startedAt), sql`${importRuns.id} desc`);
}

/** Updates run every 8 hours; two missed in a row, plus slack, is worth an alert. */
export const STALE_AFTER_HOURS = 20;

export interface CatalogStatus {
  /** As the last load or update left it; a reconcile's removals show after the next update. */
  works: number;
  /** Null until the first scheduled update has succeeded. */
  lastUpdate: string | null;
  lastReconcile: string | null;
  /** The most recent run of a scheduled stage, when it failed. */
  lastFailure: { stage: string; at: string; error: string | null } | null;
  /** True once updates have run before and none has succeeded for STALE_AFTER_HOURS. */
  stale: boolean;
}

/**
 * How many works the last run that counted them left behind. Counting the table itself reads all
 * of it, which took over a second once the catalog passed a million titles; this is asked for by
 * a monitor every minute.
 */
async function worksAtLastRun(): Promise<number> {
  const db = getDb();
  const [run] = await db
    .select({ total: sql<number>`(${importRuns.counts}->>'worksInDatabase')::int` })
    .from(importRuns)
    .where(
      and(
        eq(importRuns.ok, true),
        sql`jsonb_typeof(${importRuns.counts}->'worksInDatabase') = 'number'`,
      ),
    )
    .orderBy(desc(importRuns.startedAt))
    .limit(1);
  if (run) return run.total;
  // Before any load has been recorded (a database filled from the sample catalog).
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(works);
  return total;
}

export async function catalogStatus(now = new Date()): Promise<CatalogStatus> {
  const db = getDb();
  const lastOk = async (stage: string) => {
    const [run] = await db
      .select({ startedAt: importRuns.startedAt })
      .from(importRuns)
      .where(and(eq(importRuns.stage, stage), eq(importRuns.ok, true)))
      .orderBy(desc(importRuns.startedAt))
      .limit(1);
    return run?.startedAt ?? null;
  };
  const [update, reconcile, runs, total] = await Promise.all([
    lastOk("update"),
    lastOk("reconcile"),
    lastRuns(),
    worksAtLastRun(),
  ]);
  const failed = runs
    .filter((run) => !run.ok && (run.stage === "update" || run.stage === "reconcile"))
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
  return {
    works: total,
    lastUpdate: update?.toISOString() ?? null,
    lastReconcile: reconcile?.toISOString() ?? null,
    lastFailure: failed
      ? { stage: failed.stage, at: failed.startedAt.toISOString(), error: failed.error }
      : null,
    stale: update !== null && now.getTime() - update.getTime() > STALE_AFTER_HOURS * 3_600_000,
  };
}
