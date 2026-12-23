/** Where each stage keeps its artifact, and line-delimited JSON helpers. */
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { gunzipSync } from "node:zlib";

const dataDir = join(process.env.DATA_DIR || "./data", "catalog");

/** The pictures kept of titles (pictures.ts). */
export const picturesDir = join(process.env.DATA_DIR || "./data", "img");

export const paths = {
  dataDir,
  /** Checked in: the pinned lists the fixture catalog is built from, one per kind. */
  pinnedQids: [
    "movies",
    "tv",
    "games",
    "books",
    "manga",
    "comics",
    "albums",
    "podcasts",
    "collections",
  ].map((kind) => join(import.meta.dirname, "seed", `${kind}.qids.txt`)),
  /** Checked in: the classified fixture catalog, so seeding needs no network. */
  seedWorks: join(import.meta.dirname, "seed", "works.jsonl.gz"),
  /** Checked in: episodes of the seed's best-known series (scripts/seed-episodes.ts). */
  seedEpisodes: join(import.meta.dirname, "seed", "episodes.jsonl.gz"),
  qids: join(dataDir, "qids.txt"),
  entities: join(dataDir, "entities.jsonl"),
  redirects: join(dataDir, "redirects.jsonl"),
  refs: join(dataDir, "refs.json"),
  works: join(dataDir, "works.jsonl"),
  rejects: join(dataDir, "rejects.jsonl"),
  dumpPatterns: join(dataDir, "dump-patterns.txt"),
  /** Downloaded by the popularity stage and deleted once read. */
  qrank: join(dataDir, "qrank.csv.gz"),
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

/** Whole file in memory: only for small files (fixtures, the seed catalog, ID lists). */
export function readJsonl<T>(path: string): T[] {
  return readLines(path).map((line) => JSON.parse(line) as T);
}

/** One line at a time, so a full catalog never has to fit in memory. */
export async function* streamLines(path: string): AsyncGenerator<string> {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) if (line) yield line;
}

export async function* streamJsonl<T>(path: string): AsyncGenerator<T> {
  for await (const line of streamLines(path)) yield JSON.parse(line) as T;
}

/** Yield the items of a stream in arrays of at most `size`. */
export async function* inBatches<T>(items: AsyncIterable<T>, size: number): AsyncGenerator<T[]> {
  let batch: T[] = [];
  for await (const item of items) {
    batch.push(item);
    if (batch.length >= size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length > 0) yield batch;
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

/** Writes rows as they come. `append` continues an existing file instead of replacing it. */
export class JsonlWriter {
  private readonly fd: number;
  rows = 0;

  constructor(path: string, options: { append?: boolean } = {}) {
    mkdirSync(dirname(path), { recursive: true });
    this.fd = openSync(path, options.append ? "a" : "w");
  }

  write(row: unknown): void {
    writeSync(this.fd, `${JSON.stringify(row)}\n`);
    this.rows++;
  }

  close(): void {
    closeSync(this.fd);
  }
}

export function requireFile(path: string, producedBy: string): void {
  if (!existsSync(path)) {
    throw new Error(`${path} is missing; run the "${producedBy}" stage first`);
  }
}
