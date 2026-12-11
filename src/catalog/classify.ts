import { PLATFORM_SLUGS } from "~/db/platform-data";
import {
  type Kind,
  type KindRule,
  MAX_ALIASES,
  MAX_TITLE_LENGTH,
  RULES,
  SEASON_TYPES,
  TITLE_LANGUAGES,
} from "./rules";
import {
  bestClaims,
  type DatePrecision,
  durationMinutes,
  earliestDate,
  entityIds,
  firstQuantity,
  latestDate,
  monolingualText,
  P,
  type PartialDate,
  strings,
  type WikidataEntity,
} from "./wikidata";

/** ISO codes for the language and country entities that works point at. */
export interface Refs {
  languages: Record<string, string>;
  countries: Record<string, string>;
}

export interface ClassifiedWork {
  wikidataId: string;
  kind: Kind;
  subkind: string | null;
  isAnime: boolean;
  title: string;
  originalTitle: string | null;
  originalLanguage: string | null;
  description: string | null;
  releaseDate: string | null;
  releasePrecision: DatePrecision | null;
  /** A film's length; for a series, the length of an episode. */
  runtimeMinutes: number | null;
  /** Series only. */
  endDate: string | null;
  episodeCount: number | null;
  seasonCount: number | null;
  countries: string[];
  /** Games: canonical platform slugs. */
  platforms: string[];
  sitelinks: number;
  wikidataRevision: number | null;
  titles: { language: string; title: string; isAlias: boolean }[];
  externalIds: { source: string; value: string }[];
  /** Country, language or platform QIDs we have no code for; reported, not stored. */
  unresolved: string[];
}

/** A season of a series. Not a work: it hangs off the series by Wikidata id. */
export interface ClassifiedSeason {
  kind: "season";
  wikidataId: string;
  seriesWikidataId: string;
  /** 0 is how Wikidata numbers specials. */
  number: number;
  title: string | null;
  episodeCount: number | null;
  startDate: string | null;
  wikidataRevision: number | null;
}

/** What the classified file holds, one per line. */
export type Classified = ClassifiedWork | ClassifiedSeason;

export type Classification =
  | { ok: true; work: ClassifiedWork }
  | { ok: true; season: ClassifiedSeason }
  | { ok: false; wikidataId: string; rule: string; detail?: string };

export const isSeason = (item: Classified): item is ClassifiedSeason => item.kind === "season";

export function classify(entity: WikidataEntity, refs: Refs): Classification {
  const reject = (rule: string, detail?: string): Classification => ({
    ok: false,
    wikidataId: entity.id,
    rule,
    detail,
  });

  if (entity.type !== "item") return reject("not_an_item");

  const types = entityIds(entity, P.INSTANCE_OF);
  let lastReason: Classification = reject("no_accepted_type", types.join(","));

  for (const rule of RULES) {
    const matched = matchKind(entity, types, rule);
    if (!matched.ok) {
      if (matched.rule !== "no_accepted_type") lastReason = reject(matched.rule, matched.detail);
      continue;
    }

    const title = bestTitle(entity);
    if (!title) return reject("no_title");

    const externalIds = Object.entries(rule.externalIds).flatMap(([source, property]) =>
      strings(entity, property).map((value) => ({ source, value })),
    );
    const sitelinks = Object.keys(entity.sitelinks ?? {}).length;
    // v1's quality gate: something outside Wikidata has to know this work exists.
    if (sitelinks === 0 && externalIds.length === 0) return reject("no_presence");

    const unresolved: string[] = [];
    const countries = codes(entity, P.COUNTRY_OF_ORIGIN, (qid) => refs.countries[qid], unresolved);
    const platforms =
      rule.kind === "game"
        ? codes(entity, P.PLATFORM, (qid) => PLATFORM_SLUGS.get(qid), unresolved)
        : [];

    const original = originalTitle(entity, title, refs, unresolved);
    // Series say when they started airing far more often than when they were "published".
    const release = rule.episodic
      ? earlier(earliestDate(entity, P.PUBLICATION_DATE), earliestDate(entity, P.START_TIME))
      : earliestDate(entity, P.PUBLICATION_DATE);

    return {
      ok: true,
      work: {
        wikidataId: entity.id,
        kind: rule.kind,
        subkind: matched.subkind,
        isAnime: matched.anime || externalIds.some((id) => rule.animeSources.includes(id.source)),
        title,
        originalTitle: original.title,
        originalLanguage: original.language,
        description: entity.descriptions?.en?.value ?? null,
        releaseDate: release?.date ?? null,
        releasePrecision: release?.precision ?? null,
        runtimeMinutes: durationMinutes(entity, P.DURATION),
        endDate: rule.episodic ? (latestDate(entity, P.END_TIME)?.date ?? null) : null,
        episodeCount: rule.episodic ? count(entity, P.EPISODE_COUNT) : null,
        seasonCount: rule.episodic ? count(entity, P.SEASON_COUNT) : null,
        countries,
        platforms,
        sitelinks,
        wikidataRevision: entity.lastrevid ?? null,
        titles: collectTitles(entity),
        externalIds,
        unresolved,
      },
    };
  }

  if (types.some((type) => SEASON_TYPES.includes(type))) return classifySeason(entity, reject);
  return lastReason;
}

/** The codes for the entities a property points at, each once; unknown ones are reported. */
function codes(
  entity: WikidataEntity,
  property: string,
  lookup: (qid: string) => string | undefined,
  unresolved: string[],
): string[] {
  const out: string[] = [];
  for (const qid of entityIds(entity, property)) {
    const code = lookup(qid);
    if (!code) unresolved.push(qid);
    else if (!out.includes(code)) out.push(code);
  }
  return out;
}

function earlier(a: PartialDate | null, b: PartialDate | null): PartialDate | null {
  if (!a || !b) return a ?? b;
  return b.date < a.date ? b : a;
}

/** A whole, positive count, or null: Wikidata holds the odd 0 and 12.5. */
function count(entity: WikidataEntity, property: string): number | null {
  const value = firstQuantity(entity, property);
  return value !== null && Number.isInteger(value) && value > 0 && value < 100_000 ? value : null;
}

function classifySeason(
  entity: WikidataEntity,
  reject: (rule: string, detail?: string) => Classification,
): Classification {
  for (const claim of bestClaims(entity, P.PART_OF_SERIES)) {
    const series = claim.mainsnak.datavalue;
    if (series?.type !== "wikibase-entityid") continue;
    // The number is a qualifier on the link to the series; older items carry it on the item, and some only in their name ("series 9" in British usage).
    const qualifier = claim.qualifiers?.[P.SERIES_ORDINAL]?.[0]?.datavalue;
    const ordinal =
      (qualifier?.type === "string" ? qualifier.value : null) ??
      strings(entity, P.SERIES_ORDINAL)[0] ??
      /\b(?:season|series) (\d+)\b/i.exec(entity.labels?.en?.value ?? "")?.[1];
    if (!ordinal || !/^\d{1,3}$/.test(ordinal.trim())) {
      return reject("season_without_number", ordinal);
    }
    return {
      ok: true,
      season: {
        kind: "season",
        wikidataId: entity.id,
        seriesWikidataId: series.value.id,
        number: Number.parseInt(ordinal, 10),
        title: bestTitle(entity),
        episodeCount: count(entity, P.EPISODE_COUNT),
        startDate:
          earlier(earliestDate(entity, P.START_TIME), earliestDate(entity, P.PUBLICATION_DATE))
            ?.date ?? null,
        wikidataRevision: entity.lastrevid ?? null,
      },
    };
  }
  return reject("season_without_series");
}

type KindMatch =
  | { ok: true; subkind: string | null; anime: boolean }
  | { ok: false; rule: string; detail?: string };

function matchKind(entity: WikidataEntity, types: string[], rule: KindRule): KindMatch {
  for (const type of types) {
    const reason = rule.exclude[type];
    if (reason) return { ok: false, rule: reason, detail: type };
  }

  const episodic = isEpisodic(entity);
  const episodicType = types.find((t) => rule.episodicTypes.includes(t));
  const accepted = types.filter((t) => rule.accept[t]);
  const conditional = types.filter((t) => rule.acceptIfNotEpisodic[t]);

  if (accepted.length === 0 && conditional.length === 0) {
    return { ok: false, rule: "no_accepted_type" };
  }
  // Typed as both film and series: episodes or seasons decide (v1's rule).
  if (episodicType && (episodic || accepted.length === 0)) {
    return { ok: false, rule: "is_series", detail: episodicType };
  }
  if (accepted.length === 0 && episodic) {
    return { ok: false, rule: "is_series", detail: conditional[0] };
  }

  const traits = [
    ...accepted.map((t) => rule.accept[t]),
    ...conditional.map((t) => rule.acceptIfNotEpisodic[t]),
  ];
  return {
    ok: true,
    // "short" outranks "tv_film" when an entity carries both, and "program" is only for
    // items with no more specific type.
    subkind:
      traits.find((t) => t.subkind === "short")?.subkind ??
      traits.find((t) => t.subkind && t.subkind !== "program")?.subkind ??
      (traits.every((t) => t.subkind === "program") ? "program" : null),
    anime: traits.some((t) => t.anime),
  };
}

function isEpisodic(entity: WikidataEntity): boolean {
  const episodes = firstQuantity(entity, P.EPISODE_COUNT);
  const seasons = firstQuantity(entity, P.SEASON_COUNT);
  return (episodes !== null && episodes > 1) || (seasons !== null && seasons > 0);
}

/** English label, then the language-neutral label, then the work's own title claim (from v1). */
function bestTitle(entity: WikidataEntity): string | null {
  const title =
    entity.labels?.en?.value ??
    entity.labels?.mul?.value ??
    monolingualText(entity, P.TITLE)?.text ??
    null;
  return title?.trim() || null;
}

function originalTitle(
  entity: WikidataEntity,
  title: string,
  refs: Refs,
  unresolved: string[],
): { title: string | null; language: string | null } {
  const languageQid = entityIds(entity, P.ORIGINAL_LANGUAGE)[0];
  const languageCode = languageQid ? (refs.languages[languageQid] ?? null) : null;
  if (languageQid && !languageCode) unresolved.push(languageQid);

  const claim = monolingualText(entity, P.TITLE);
  const language = languageCode ?? claim?.language ?? null;

  if (claim && claim.text !== title) return { title: claim.text, language };
  if (languageCode && languageCode !== "en") {
    const label = entity.labels?.[languageCode]?.value;
    if (label && label !== title) return { title: label, language };
  }
  return { title: null, language };
}

/**
 * Labels in the kept languages, then aliases, deduplicated case-insensitively. The first
 * language to supply a string keeps it, so "Titanic" is stored once, not nine times.
 */
function collectTitles(entity: WikidataEntity): ClassifiedWork["titles"] {
  const seen = new Set<string>();
  const out: ClassifiedWork["titles"] = [];
  const add = (language: string, raw: string, isAlias: boolean) => {
    const title = raw.trim();
    if (!title || title.length > MAX_TITLE_LENGTH) return;
    const key = title.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ language, title, isAlias });
  };

  for (const language of TITLE_LANGUAGES) {
    const label = entity.labels?.[language]?.value;
    if (label) add(language, label, false);
  }
  let aliases = 0;
  for (const language of TITLE_LANGUAGES) {
    for (const alias of entity.aliases?.[language] ?? []) {
      if (aliases >= MAX_ALIASES) return out;
      const before = out.length;
      add(language, alias.value, true);
      if (out.length > before) aliases++;
    }
  }
  return out;
}
