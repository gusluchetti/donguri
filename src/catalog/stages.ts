/**
 * Network and file stages of the catalog importer. Each reads the previous stage's artefact and
 * writes its own, so any of them can be re-run alone.
 *
 *   select    SPARQL            -> qids.txt
 *   fetch     qids.txt          -> entities.jsonl, redirects.json, refs.json
 *   classify  entities + refs   -> works.jsonl, rejects.jsonl
 *   load      works + rejects   -> database            (load.ts)
 */
import { existsSync } from "node:fs";
import { BATCH_SIZE, getEntities, selectItems } from "./api";
import { type ClassifiedWork, classify, type Refs } from "./classify";
import { paths, readJson, readJsonl, readLines, requireFile, writeJsonl, writeText } from "./files";
import { MOVIE, RULES, TITLE_LANGUAGES } from "./rules";
import { type Claim, entityIds, P, strings, type WikidataEntity } from "./wikidata";

export interface StageOptions {
  /** Trace only these QIDs through the stage. */
  only?: string[];
  limit?: number;
  log: (message: string) => void;
}

export type Counts = Record<string, number | Record<string, number>>;

/** Best-known films by number of Wikipedia editions: a small, recognisable test catalog. */
export async function select(options: StageOptions): Promise<Counts> {
  const limit = options.limit ?? 2000;
  const types = Object.keys(MOVIE.accept)
    .map((q) => `wd:${q}`)
    .join(" ");
  const ids = await selectItems(`
    SELECT ?item ?sitelinks WHERE {
      VALUES ?type { ${types} }
      ?item wdt:P31 ?type ; wikibase:sitelinks ?sitelinks .
      FILTER(?sitelinks >= 25)
    }
    GROUP BY ?item ?sitelinks
    ORDER BY DESC(?sitelinks) ?item
    LIMIT ${limit}`);
  writeText(paths.qids, `${ids.join("\n")}\n`);
  options.log(`wrote ${ids.length} QIDs to ${paths.qids}`);
  return { selected: ids.length };
}

/**
 * Keep what any stage reads and drop the bulk: references, qualifiers, sitelink titles, and
 * labels, descriptions and aliases in languages we don't store.
 */
function slim(entity: WikidataEntity, originalLanguages: Set<string>): WikidataEntity {
  const keep = new Set<string>([...TITLE_LANGUAGES, ...originalLanguages]);
  const pick = <T>(record: Record<string, T> | undefined) =>
    Object.fromEntries(Object.entries(record ?? {}).filter(([language]) => keep.has(language)));
  const claims: Record<string, Claim[]> = {};
  for (const [property, list] of Object.entries(entity.claims ?? {})) {
    claims[property] = list.map((c) => ({
      rank: c.rank,
      mainsnak: { snaktype: c.mainsnak.snaktype, datavalue: c.mainsnak.datavalue },
    }));
  }
  return {
    id: entity.id,
    type: entity.type,
    lastrevid: entity.lastrevid,
    labels: pick(entity.labels),
    descriptions: entity.descriptions?.en ? { en: entity.descriptions.en } : {},
    aliases: pick(entity.aliases),
    claims,
    sitelinks: Object.fromEntries(Object.keys(entity.sitelinks ?? {}).map((site) => [site, 1])),
  };
}

/**
 * A code claim of any rank, current ones first. Wikidata deprecates the code on entities such
 * as "Netherlands" (the constituent country) and on dissolved states, but it is still the code
 * people know them by.
 */
function anyRank(entity: WikidataEntity, property: string): string | null {
  const current = strings(entity, property)[0];
  if (current) return current;
  for (const claim of entity.claims?.[property] ?? []) {
    const dv = claim.mainsnak.datavalue;
    if (dv?.type === "string") return dv.value;
  }
  return null;
}

/** Dissolved states with no ISO code of their own on Wikidata. */
const COUNTRY_OVERRIDES: Record<string, string> = {
  Q713750: "DE", // West Germany
  Q16957: "DD", // East Germany
};

function countryCode(entity: WikidataEntity): string | null {
  const code =
    COUNTRY_OVERRIDES[entity.id] ??
    anyRank(entity, P.ISO_3166_1_ALPHA_2) ??
    // ISO 3166-3 (former countries): the first two letters are the retired alpha-2 code.
    anyRank(entity, P.ISO_3166_3)?.slice(0, 2);
  return code ? code.toUpperCase() : null;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function fetchStage(options: StageOptions): Promise<Counts> {
  const source = options.only ? null : existsSync(paths.qids) ? paths.qids : paths.pinnedQids;
  const ids = options.only ?? readLines(source as string).slice(0, options.limit);
  options.log(`fetching ${ids.length} entities${source ? ` listed in ${source}` : ""}`);

  const raw: WikidataEntity[] = [];
  const redirects: Record<string, string> = {};
  const missing: string[] = [];
  for (const batch of chunks(ids, BATCH_SIZE)) {
    const result = await getEntities(batch, "info|labels|descriptions|aliases|claims|sitelinks");
    raw.push(...result.entities);
    Object.assign(redirects, result.redirects);
    missing.push(...result.missing);
    if (raw.length % 500 < BATCH_SIZE) options.log(`  ${raw.length}/${ids.length}`);
  }

  // Country and language entities the works point at, resolved to ISO codes.
  const countryIds = new Set<string>();
  const languageIds = new Set<string>();
  for (const entity of raw) {
    for (const id of entityIds(entity, P.COUNTRY_OF_ORIGIN)) countryIds.add(id);
    for (const id of entityIds(entity, P.ORIGINAL_LANGUAGE)) languageIds.add(id);
  }
  const refs: Refs = { languages: {}, countries: {} };
  for (const batch of chunks([...countryIds, ...languageIds], BATCH_SIZE)) {
    for (const ref of (await getEntities(batch, "claims")).entities) {
      const country = countryCode(ref);
      const language = anyRank(ref, P.ISO_639_1) ?? anyRank(ref, P.ISO_639_3);
      if (country && countryIds.has(ref.id)) refs.countries[ref.id] = country;
      if (language && languageIds.has(ref.id)) refs.languages[ref.id] = language;
    }
  }

  const originalLanguages = new Set(Object.values(refs.languages));
  const seen = new Set<string>();
  const entities = raw
    .filter((e) => !seen.has(e.id) && seen.add(e.id))
    .map((e) => slim(e, originalLanguages));

  // A trace run must not clobber the full artefacts.
  if (options.only) {
    for (const entity of entities) options.log(JSON.stringify(entity));
  } else {
    writeJsonl(paths.entities, entities);
    writeText(paths.redirects, `${JSON.stringify(redirects, null, 2)}\n`);
    writeText(paths.refs, `${JSON.stringify(refs, null, 2)}\n`);
  }
  return {
    requested: ids.length,
    fetched: entities.length,
    redirected: Object.keys(redirects).length,
    missing: missing.length,
    countries: Object.keys(refs.countries).length,
    languages: Object.keys(refs.languages).length,
  };
}

export interface Reject {
  wikidataId: string;
  rule: string;
  detail?: string;
  title?: string;
}

export function classifyStage(options: StageOptions): Counts {
  requireFile(paths.entities, "fetch");
  requireFile(paths.refs, "fetch");
  const refs = readJson<Refs>(paths.refs);
  let entities = readJsonl<WikidataEntity>(paths.entities);
  if (options.only) entities = entities.filter((e) => options.only?.includes(e.id));

  const works: ClassifiedWork[] = [];
  const rejects: Reject[] = [];
  const byRule: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  const unresolved: Record<string, number> = {};
  for (const entity of entities) {
    const result = classify(entity, refs);
    if (result.ok) {
      works.push(result.work);
      const key = result.work.subkind
        ? `${result.work.kind}/${result.work.subkind}`
        : result.work.kind;
      byKind[key] = (byKind[key] ?? 0) + 1;
      for (const qid of result.work.unresolved) unresolved[qid] = (unresolved[qid] ?? 0) + 1;
    } else {
      rejects.push({
        wikidataId: result.wikidataId,
        rule: result.rule,
        detail: result.detail,
        title: entity.labels?.en?.value,
      });
      byRule[result.rule] = (byRule[result.rule] ?? 0) + 1;
    }
  }

  if (options.only) {
    for (const work of works) options.log(JSON.stringify(work, null, 2));
    for (const reject of rejects) options.log(`rejected: ${JSON.stringify(reject)}`);
  } else {
    writeJsonl(paths.works, works);
    writeJsonl(paths.rejects, rejects);
  }
  return {
    entities: entities.length,
    accepted: works.length,
    rejected: rejects.length,
    kinds: RULES.length,
    byKind,
    byRule,
    unresolvedRefs: unresolved,
  };
}
