/**
 * The step both entity sources share. The API fetch and the dump stream hand raw Wikidata
 * entities to an `Ingest`, which resolves the countries and languages they point at to ISO
 * codes, drops everything no later stage reads, and appends the result to entities.jsonl.
 */
import { existsSync } from "node:fs";
import { BATCH_SIZE, type FetchedBatch, getEntities } from "./api";
import type { Refs } from "./classify";
import { JsonlWriter, paths, readJson, streamLines, writeText } from "./files";
import { TITLE_LANGUAGES } from "./rules";
import { type Claim, entityIds, P, strings, type WikidataEntity } from "./wikidata";

/**
 * Keep what any stage reads and drop the bulk: references, qualifiers (all but a season's number
 * within its series), sitelink titles, and labels, descriptions and aliases in languages we
 * don't store.
 */
export function slim(entity: WikidataEntity, originalLanguages: Set<string>): WikidataEntity {
  const keep = new Set<string>([...TITLE_LANGUAGES, ...originalLanguages]);
  const pick = <T>(record: Record<string, T> | undefined) =>
    Object.fromEntries(Object.entries(record ?? {}).filter(([language]) => keep.has(language)));
  const claims: Record<string, Claim[]> = {};
  for (const [property, list] of Object.entries(entity.claims ?? {})) {
    claims[property] = list.map((c) => {
      const claim: Claim = {
        rank: c.rank,
        mainsnak: { snaktype: c.mainsnak.snaktype, datavalue: c.mainsnak.datavalue },
      };
      const ordinal = property === P.PART_OF_SERIES && c.qualifiers?.[P.SERIES_ORDINAL];
      if (ordinal) {
        claim.qualifiers = {
          [P.SERIES_ORDINAL]: ordinal.map((q) => ({
            snaktype: q.snaktype,
            datavalue: q.datavalue,
          })),
        };
      }
      return claim;
    });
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

export { chunks };

/** How reference entities are fetched; replaceable so tests need no network. */
export type Lookup = (ids: string[], props: string) => Promise<FetchedBatch>;

const ID_AT_START = /^\{"id":"(Q\d+)"/;

export class Ingest {
  readonly refs: Refs = { languages: {}, countries: {} };
  /** Country and language QIDs already looked up, whether or not they had a code. */
  private readonly asked = new Set<string>();
  /** Entities already in the file, so a resumed or repeated entity is written once. */
  readonly written = new Set<string>();
  private writer: JsonlWriter | null = null;

  private constructor(
    private readonly dryRun: boolean,
    private readonly lookup: Lookup,
  ) {}

  /**
   * `resume` continues the existing entities.jsonl and refs.json; otherwise they are replaced.
   * `dryRun` (trace runs) writes nothing.
   */
  static async open(
    options: { resume?: boolean; dryRun?: boolean; lookup?: Lookup } = {},
  ): Promise<Ingest> {
    const ingest = new Ingest(options.dryRun ?? false, options.lookup ?? getEntities);
    const resume = options.resume && existsSync(paths.entities);
    if (resume) {
      if (existsSync(paths.refs)) {
        const saved = readJson<Refs>(paths.refs);
        Object.assign(ingest.refs.languages, saved.languages);
        Object.assign(ingest.refs.countries, saved.countries);
        for (const id of [...Object.keys(saved.languages), ...Object.keys(saved.countries)]) {
          ingest.asked.add(id);
        }
      }
      for await (const line of streamLines(paths.entities)) {
        const id = ID_AT_START.exec(line)?.[1];
        if (id) ingest.written.add(id);
      }
    }
    if (!ingest.dryRun) ingest.writer = new JsonlWriter(paths.entities, { append: resume });
    return ingest;
  }

  /** Slim and store a batch of raw entities. Returns the slimmed ones that were new. */
  async add(raw: WikidataEntity[]): Promise<WikidataEntity[]> {
    const fresh = raw.filter((entity) => !this.written.has(entity.id));
    await this.resolveRefs(fresh);
    const out: WikidataEntity[] = [];
    for (const entity of fresh) {
      if (this.written.has(entity.id)) continue;
      this.written.add(entity.id);
      // Besides the common languages, keep labels in the work's own original language.
      const own = entityIds(entity, P.ORIGINAL_LANGUAGE).map((id) => this.refs.languages[id]);
      const slimmed = slim(entity, new Set(own.filter(Boolean)));
      this.writer?.write(slimmed);
      out.push(slimmed);
    }
    return out;
  }

  /** Look up the ISO codes of countries and languages not seen before. */
  private async resolveRefs(entities: WikidataEntity[]): Promise<void> {
    const countryIds = new Set<string>();
    const languageIds = new Set<string>();
    for (const entity of entities) {
      for (const id of entityIds(entity, P.COUNTRY_OF_ORIGIN)) countryIds.add(id);
      for (const id of entityIds(entity, P.ORIGINAL_LANGUAGE)) languageIds.add(id);
    }
    const unknown = [...countryIds, ...languageIds].filter((id) => !this.asked.has(id));
    for (const batch of chunks([...new Set(unknown)], BATCH_SIZE)) {
      for (const ref of (await this.lookup(batch, "claims")).entities) {
        const country = countryCode(ref);
        const language = anyRank(ref, P.ISO_639_1) ?? anyRank(ref, P.ISO_639_3);
        if (country && countryIds.has(ref.id)) this.refs.countries[ref.id] = country;
        if (language && languageIds.has(ref.id)) this.refs.languages[ref.id] = language;
      }
      for (const id of batch) this.asked.add(id);
    }
  }

  /** Save the reference codes next to the entities. Call when the source is exhausted. */
  close(): void {
    this.writer?.close();
    if (!this.dryRun) writeText(paths.refs, `${JSON.stringify(this.refs, null, 2)}\n`);
  }
}
