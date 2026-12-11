/** Run history of the importer, kept in the database so monitoring can read it. */
import { desc, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns } from "~/db/schema";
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
