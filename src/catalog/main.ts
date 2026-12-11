/**
 * Catalog importer.
 *
 *   bun run catalog <stage> [--only Q123,Q456] [--limit N]
 *
 * Stages: select, fetch, classify, load, all (fetch → classify → load), seed (load the
 * checked-in fixture catalog), status (last run of each stage).
 */
import { existsSync } from "node:fs";
import { paths, type RunRecord, readJsonl, recordRun } from "./files";
import { loadStage } from "./load";
import { type Counts, classifyStage, fetchStage, type StageOptions, select } from "./stages";

/** This is a command-line tool: its output is the product, not logging. */
const out = (line: string) => process.stdout.write(`${line}\n`);

const STAGES: Record<string, (options: StageOptions) => Promise<Counts> | Counts> = {
  select,
  fetch: fetchStage,
  classify: classifyStage,
  load: (options) => loadStage(options),
  seed: (options) => loadStage(options, paths.seedWorks),
};
const CHAINS: Record<string, string[]> = { all: ["fetch", "classify", "load"] };

function parseArgs(argv: string[]) {
  const [stage, ...rest] = argv;
  const value = (flag: string) => {
    const i = rest.indexOf(flag);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const only = value("--only")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const limit = value("--limit");
  return { stage, only, limit: limit ? Number.parseInt(limit, 10) : undefined };
}

function status(): void {
  if (!existsSync(paths.runs)) {
    out("no runs recorded yet");
    return;
  }
  const last = new Map<string, RunRecord>();
  for (const run of readJsonl<RunRecord>(paths.runs)) last.set(run.stage, run);
  for (const run of last.values()) {
    out(`${run.stage.padEnd(9)} ${run.ok ? "ok    " : "FAILED"} ${run.startedAt}  ${run.seconds}s`);
    out(`          ${JSON.stringify(run.counts)}`);
    if (run.error) out(`          ${run.error}`);
  }
}

async function runStage(name: string, options: StageOptions): Promise<void> {
  const started = Date.now();
  const record = (ok: boolean, counts: Counts, error?: string) => {
    // Trace runs are for looking, not for the history.
    if (options.only) return;
    recordRun({
      stage: name,
      startedAt: new Date(started).toISOString(),
      seconds: Math.round((Date.now() - started) / 100) / 10,
      ok,
      counts,
      error,
    });
  };
  try {
    const counts = await STAGES[name](options);
    record(true, counts);
    out(`[${name}] ${JSON.stringify(counts)}`);
  } catch (error) {
    record(false, {}, error instanceof Error ? error.message : String(error));
    throw error;
  }
}

const { stage, only, limit } = parseArgs(process.argv.slice(2));
if (stage === "status") {
  status();
} else if (stage && (STAGES[stage] || CHAINS[stage])) {
  const log = (message: string) => out(`[${stage}] ${message}`);
  for (const name of CHAINS[stage] ?? [stage]) await runStage(name, { only, limit, log });
  process.exit(0);
} else {
  process.stderr.write(
    `usage: bun run catalog <${[...Object.keys(STAGES), ...Object.keys(CHAINS), "status"].join("|")}> [--only Q1,Q2] [--limit N]\n`,
  );
  process.exit(1);
}
