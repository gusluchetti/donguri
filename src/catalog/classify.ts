import {
  type Kind,
  type KindRule,
  MAX_ALIASES,
  MAX_TITLE_LENGTH,
  RULES,
  TITLE_LANGUAGES,
} from "./rules";
import {
  type DatePrecision,
  durationMinutes,
  earliestDate,
  entityIds,
  firstQuantity,
  monolingualText,
  P,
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
  runtimeMinutes: number | null;
  countries: string[];
  sitelinks: number;
  wikidataRevision: number | null;
  titles: { language: string; title: string; isAlias: boolean }[];
  externalIds: { source: string; value: string }[];
  /** Country or language QIDs with no ISO code in refs; reported, not stored. */
  unresolved: string[];
}

export type Classification =
  | { ok: true; work: ClassifiedWork }
  | { ok: false; wikidataId: string; rule: string; detail?: string };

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
    const countries: string[] = [];
    for (const qid of entityIds(entity, P.COUNTRY_OF_ORIGIN)) {
      const code = refs.countries[qid];
      if (!code) unresolved.push(qid);
      else if (!countries.includes(code)) countries.push(code);
    }

    const original = originalTitle(entity, title, refs, unresolved);
    const release = earliestDate(entity, P.PUBLICATION_DATE);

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
        countries,
        sitelinks,
        wikidataRevision: entity.lastrevid ?? null,
        titles: collectTitles(entity),
        externalIds,
        unresolved,
      },
    };
  }

  return lastReason;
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
    // "short" outranks "tv_film" when an entity carries both.
    subkind:
      traits.find((t) => t.subkind === "short")?.subkind ??
      traits.find((t) => t.subkind)?.subkind ??
      null,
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
