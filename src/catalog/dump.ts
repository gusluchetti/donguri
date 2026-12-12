/**
 * Dump stage: read the full Wikidata JSON dump as a stream and keep only the entities whose
 * type some rule accepts. Nothing but the kept entities touches the disk:
 *
 *   download (resumes on a dropped connection) -> igzip -> rg for accepted type ids -> ingest
 *
 * The dump is one entity per line. rg does the bulk of the work, discarding about 98% of
 * the lines before any JSON is parsed; the exact check on "instance of" happens here.
 *
 * The two tools are the whole speed of this stage, which is bound by one processor: on the
 * 1 vCPU droplet (2026-12-12, 300 MB of the dump) gzip + GNU grep took 35 s, igzip (isa-l)
 * + ripgrep 10 s. That is about 5 hours against 1.5 for the full dump.
 *
 * DUMP_URL picks the source: an https URL or a local file, .gz or .bz2. The default is the
 * Your.org mirror, which served the droplet at 116 MB/s on 2026-12-11 against 5 MB/s from
 * dumps.wikimedia.org.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import type { Writable } from "node:stream";
import { paths, writeText } from "./files";
import { Ingest } from "./ingest";
import { acceptedTypes } from "./rules";
import type { Counts, StageOptions } from "./stages";
import { entityIds, P, type WikidataEntity } from "./wikidata";

const DEFAULT_URL =
  "https://dumps.wikimedia.your.org/other/wikibase/wikidatawiki/latest-all.json.gz";
const USER_AGENT = "donguri-import-bot/2.0 (https://donguri.app)";
const BATCH = 500;
const MAX_RECONNECTS = 50;

/** Parse one dump line; null for the array brackets and for entities of no accepted type. */
export function parseDumpLine(line: string, types: Set<string>): WikidataEntity | null {
  const text = line.endsWith(",") ? line.slice(0, -1) : line;
  if (!text.startsWith("{")) return null;
  const entity = JSON.parse(text) as WikidataEntity;
  // rg matches the id anywhere in the line (a film's "based on", say); only P31 counts.
  return entityIds(entity, P.INSTANCE_OF).some((type) => types.has(type)) ? entity : null;
}

/** Write to a child's stdin, waiting whenever its pipe is full. */
async function send(sink: Writable, chunk: Uint8Array): Promise<void> {
  if (!sink.write(chunk)) await once(sink, "drain");
}

/** Feed the compressed bytes to `sink`, reconnecting with a Range request when the link drops. */
async function download(
  url: string,
  sink: Writable,
  signal: AbortSignal,
  progress: (received: number, total: number, modified: string | null) => void,
): Promise<void> {
  let received = 0;
  let total = 0;
  let modified: string | null = null;
  let reconnects = 0;
  for (;;) {
    try {
      const response = await fetch(url, {
        signal,
        headers: {
          "User-Agent": USER_AGENT,
          ...(received > 0 ? { Range: `bytes=${received}-` } : {}),
        },
      });
      if (received > 0 && response.status !== 206) {
        throw new Error(`the server ignored the resume request (HTTP ${response.status})`, {
          cause: "fatal",
        });
      }
      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status} for ${url}`, {
          cause: response.status < 500 && response.status !== 429 ? "fatal" : undefined,
        });
      }
      if (received === 0) {
        total = Number(response.headers.get("content-length") ?? 0);
        modified = response.headers.get("last-modified");
      }
      for await (const chunk of response.body) {
        await send(sink, chunk);
        received += chunk.byteLength;
        progress(received, total, modified);
      }
      if (total > 0 && received < total) throw new Error("connection closed early");
      break;
    } catch (error) {
      if (signal.aborted) break;
      if ((error as Error).cause === "fatal" || ++reconnects > MAX_RECONNECTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(60_000, 2000 * reconnects)));
    }
  }
  sink.end();
}

async function* lines(stream: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of stream) {
    const parts = (rest + decoder.decode(chunk, { stream: true })).split("\n");
    rest = parts.pop() ?? "";
    for (const part of parts) if (part) yield part;
  }
  if (rest) yield rest;
}

export interface DumpProgress {
  /** Lines rg let through. */
  matched: number;
  /** Compressed bytes read so far. */
  bytes: number;
  /** When the dump file was made, as the server reports it. */
  modified?: string;
}

/**
 * The entities of an accepted type in the dump at `url`, in dump order. Stopping the loop
 * early stops the download.
 */
export async function* dumpEntities(
  url: string,
  types: Set<string>,
  progress: DumpProgress = { matched: 0, bytes: 0 },
  log: (message: string) => void = () => {},
): AsyncGenerator<WikidataEntity> {
  // The id as it appears inside a claim's value: `"id":"Q11424"`.
  writeText(paths.dumpPatterns, `${[...types].map((id) => `"id":"${id}"`).join("\n")}\n`);
  const decompress = url.endsWith(".bz2") ? "bzip2 -dc" : "igzip -dc";
  const filter = spawn(
    "sh",
    ["-c", `${decompress} | rg -F -f "$1" 2>/dev/null`, "sh", paths.dumpPatterns],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  // Closing the pipe early (a --limit run) is not an error.
  filter.stdin.on("error", () => {});

  const abort = new AbortController();
  const started = Date.now();
  let nextReport = 2 * 1024 ** 3;
  const feed = /^https?:/.test(url)
    ? download(url, filter.stdin, abort.signal, (received, total, modified) => {
        progress.bytes = received;
        if (modified) progress.modified = new Date(modified).toISOString();
        if (received < nextReport) return;
        nextReport = received + 2 * 1024 ** 3;
        const minutes = ((Date.now() - started) / 60_000).toFixed(0);
        const share = total > 0 ? ` of ${(total / 1024 ** 3).toFixed(0)} GB` : "";
        log(`  ${(received / 1024 ** 3).toFixed(1)} GB${share} after ${minutes} min`);
      })
    : (async () => {
        for await (const chunk of createReadStream(url)) {
          if (abort.signal.aborted) break;
          await send(filter.stdin, chunk as Uint8Array);
          progress.bytes += (chunk as Uint8Array).byteLength;
        }
        filter.stdin.end();
      })();
  // A failed download must stop the run, not leave the reader waiting on a dead pipe.
  let feedError: unknown;
  const feeding = feed.catch((error) => {
    if (!abort.signal.aborted) feedError = error;
    filter.kill();
  });

  try {
    for await (const line of lines(filter.stdout)) {
      progress.matched++;
      const entity = parseDumpLine(line, types);
      if (entity) yield entity;
    }
  } finally {
    abort.abort();
    filter.stdin.destroy();
    filter.kill();
    await feeding;
  }
  if (feedError) throw feedError;
}

export async function dumpStage(options: StageOptions): Promise<Counts> {
  const url = process.env.DUMP_URL || DEFAULT_URL;
  options.log(`reading ${url}`);
  const ingest = await Ingest.open({ dryRun: Boolean(options.only) });
  const progress: DumpProgress = { matched: 0, bytes: 0 };
  let kept = 0;
  let batch: WikidataEntity[] = [];
  const flush = async () => {
    const added = await ingest.add(batch);
    kept += added.length;
    if (options.only) for (const entity of added) options.log(JSON.stringify(entity));
    batch = [];
  };

  for await (const entity of dumpEntities(url, new Set(acceptedTypes()), progress, options.log)) {
    if (options.only && !options.only.includes(entity.id)) continue;
    batch.push(entity);
    if (batch.length >= BATCH) await flush();
    if (options.limit && kept + batch.length >= options.limit) break;
  }
  await flush();
  ingest.close();

  return {
    kept,
    matched: progress.matched,
    downloadedMb: Math.round(progress.bytes / 1024 ** 2),
    // The first update after a bootstrap looks for changes from this moment on.
    ...(progress.modified ? { dumpModified: progress.modified } : {}),
    countries: Object.keys(ingest.refs.countries).length,
    languages: Object.keys(ingest.refs.languages).length,
  };
}
