/**
 * Network and file stages of the catalog importer. Each reads the previous stage's artifact and
 * writes its own, so any of them can be re-run alone. Nothing here holds the catalog in memory.
 *
 *   select    query service      -> qids.txt
 *   fetch     qids.txt + API     -> entities.jsonl, redirects.jsonl, refs.json
 *   dump      the full dump      -> entities.jsonl, refs.json            (dump.ts)
 *   classify  entities + refs    -> works.jsonl, rejects.jsonl
 *   load      works + rejects    -> database                             (load.ts)
 *
 * Keeping a loaded catalog current is separate and needs no files (update.ts):
 *
 *   update     items changed since the last run -> database
 *   reconcile  items deleted, merged or no longer of an accepted type -> database
 */
import { existsSync } from "node:fs";
import { apiStats, BATCH_SIZE, getEntities, selectItems } from "./api";
import { classify, isWork, type Refs } from "./classify";
import {
  JsonlWriter,
  paths,
  readJson,
  readLines,
  requireFile,
  streamJsonl,
  writeText,
} from "./files";
import { chunks, Ingest } from "./ingest";
import { acceptedTypes, RULES } from "./rules";
import type { WikidataEntity } from "./wikidata";

export interface StageOptions {
  /** Trace only these QIDs through the stage. For refresh: read only these again, and write. */
  only?: string[];
  limit?: number;
  /** refresh: read every item of these Wikidata types, stored or not. */
  types?: string[];
  /** fetch: continue an interrupted run instead of starting over. */
  resume?: boolean;
  /** update: look for changes from this moment on, instead of from the last run. */
  since?: string;
  /** reconcile: go ahead even when an unusually large share of the catalog would be removed. */
  force?: boolean;
  log: (message: string) => void;
}

/** What a stage did, kept in its run record. Lists are for the report email (see report.ts). */
export type Counts = Record<string, number | string | Record<string, number> | object[]>;

/**
 * Every item of an accepted type. With --limit, only the best-known ones by number of
 * Wikipedia editions: a small, recognizable catalog for fixtures and development.
 */
export async function select(options: StageOptions): Promise<Counts> {
  const types = acceptedTypes();
  const ids = new Set<string>();
  if (options.limit) {
    const values = types.map((q) => `wd:${q}`).join(" ");
    for (const id of await selectItems(`
      SELECT ?item ?sitelinks WHERE {
        VALUES ?type { ${values} }
        ?item wdt:P31 ?type ; wikibase:sitelinks ?sitelinks .
        FILTER(?sitelinks >= 25)
      }
      GROUP BY ?item ?sitelinks
      ORDER BY DESC(?sitelinks) ?item
      LIMIT ${options.limit}`)) {
      ids.add(id);
    }
  } else {
    // One plain query per type: each answers in seconds, where a combined one can time out.
    for (const type of types) {
      const found = await selectItems(`SELECT ?item WHERE { ?item wdt:P31 wd:${type} }`);
      for (const id of found) ids.add(id);
      options.log(`  ${type}: ${found.length}`);
    }
  }
  writeText(paths.qids, `${[...ids].join("\n")}\n`);
  options.log(`wrote ${ids.size} QIDs to ${paths.qids}`);
  return { selected: ids.size };
}

export async function fetchStage(options: StageOptions): Promise<Counts> {
  const sources = options.only ? [] : existsSync(paths.qids) ? [paths.qids] : paths.pinnedQids;
  const source = sources.join(", ") || null;
  const ids = options.only ?? sources.flatMap((file) => readLines(file)).slice(0, options.limit);
  const resume = Boolean(options.resume) && !options.only;
  const ingest = await Ingest.open({ resume, dryRun: Boolean(options.only) });
  const todo = ids.filter((id) => !ingest.written.has(id));
  options.log(
    `fetching ${todo.length} entities${source ? ` listed in ${source}` : ""}` +
      (resume ? ` (${ids.length - todo.length} already here)` : ""),
  );

  const redirects = options.only ? null : new JsonlWriter(paths.redirects, { append: resume });
  let fetched = 0;
  let redirected = 0;
  let missing = 0;
  let nextReport = 5000;
  for (const batch of chunks(todo, BATCH_SIZE)) {
    const result = await getEntities(batch, "info|labels|descriptions|aliases|claims|sitelinks");
    const added = await ingest.add(result.entities);
    fetched += added.length;
    missing += result.missing.length;
    for (const [from, to] of Object.entries(result.redirects)) {
      redirects?.write({ from, to });
      redirected++;
    }
    if (options.only) for (const entity of added) options.log(JSON.stringify(entity));
    if (fetched >= nextReport) {
      options.log(`  ${fetched}/${todo.length}`);
      nextReport += 5000;
    }
  }
  redirects?.close();
  ingest.close();

  return {
    requested: todo.length,
    fetched,
    redirected,
    missing,
    apiRequests: apiStats.requests,
    apiRetries: apiStats.retries,
    countries: Object.keys(ingest.refs.countries).length,
    languages: Object.keys(ingest.refs.languages).length,
  };
}

export interface Reject {
  wikidataId: string;
  rule: string;
  detail?: string;
  title?: string;
}

export async function classifyStage(options: StageOptions): Promise<Counts> {
  requireFile(paths.entities, "fetch");
  requireFile(paths.refs, "fetch");
  const refs = readJson<Refs>(paths.refs);
  const works = options.only ? null : new JsonlWriter(paths.works);
  const rejects = options.only ? null : new JsonlWriter(paths.rejects);

  let entities = 0;
  let accepted = 0;
  let rejected = 0;
  const byRule: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  const unresolved: Record<string, number> = {};
  for await (const entity of streamJsonl<WikidataEntity>(paths.entities)) {
    if (options.only && !options.only.includes(entity.id)) continue;
    entities++;
    const result = classify(entity, refs);
    if (result.ok) {
      accepted++;
      const item = result.item;
      const key = isWork(item) && item.subkind ? `${item.kind}/${item.subkind}` : item.kind;
      byKind[key] = (byKind[key] ?? 0) + 1;
      if (isWork(item)) {
        for (const qid of item.unresolved) unresolved[qid] = (unresolved[qid] ?? 0) + 1;
      }
      if (works) works.write(item);
      else options.log(JSON.stringify(item, null, 2));
    } else {
      rejected++;
      byRule[result.rule] = (byRule[result.rule] ?? 0) + 1;
      const reject: Reject = {
        wikidataId: result.wikidataId,
        rule: result.rule,
        detail: result.detail,
        title: entity.labels?.en?.value,
      };
      if (rejects) rejects.write(reject);
      else options.log(`rejected: ${JSON.stringify(reject)}`);
    }
  }
  works?.close();
  rejects?.close();

  return {
    entities,
    accepted,
    rejected,
    kinds: RULES.length,
    byKind,
    byRule,
    unresolvedRefs: Object.keys(unresolved).length,
  };
}
