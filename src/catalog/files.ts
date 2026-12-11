/** Where each stage keeps its artefact, and line-delimited JSON helpers. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";

const dataDir = join(process.env.DATA_DIR || "./data", "catalog");

export const paths = {
  dataDir,
  /** Checked in: the pinned list the fixture catalog is built from. */
  pinnedQids: join(import.meta.dirname, "seed", "movies.qids.txt"),
  /** Checked in: the classified fixture catalog, so seeding needs no network. */
  seedWorks: join(import.meta.dirname, "seed", "works.jsonl.gz"),
  qids: join(dataDir, "qids.txt"),
  entities: join(dataDir, "entities.jsonl"),
  redirects: join(dataDir, "redirects.json"),
  refs: join(dataDir, "refs.json"),
  works: join(dataDir, "works.jsonl"),
  rejects: join(dataDir, "rejects.jsonl"),
  runs: join(dataDir, "runs.jsonl"),
};

export function readLines(path: string): string[] {
  const raw = path.endsWith(".gz")
    ? gunzipSync(readFileSync(path)).toString("utf8")
    : readFileSync(path, "utf8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function readJsonl<T>(path: string): T[] {
  return readLines(path).map((line) => JSON.parse(line) as T);
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export function writeJsonl(path: string, rows: unknown[]): void {
  writeText(path, rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
}

export function requireFile(path: string, producedBy: string): void {
  if (!existsSync(path)) {
    throw new Error(`${path} is missing; run the "${producedBy}" stage first`);
  }
}

export interface RunRecord {
  stage: string;
  startedAt: string;
  seconds: number;
  ok: boolean;
  counts: Record<string, number | Record<string, number>>;
  error?: string;
}

export function recordRun(run: RunRecord): void {
  mkdirSync(dataDir, { recursive: true });
  appendFileSync(paths.runs, `${JSON.stringify(run)}\n`);
}
