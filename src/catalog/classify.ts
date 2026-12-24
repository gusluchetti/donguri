import { PLATFORM_SLUGS } from "~/db/platform-data";
import type { WorkType } from "~/db/words";
import { genreSlugs } from "./genres";
import {
  ADULT_TYPES,
  AGE_RATINGS,
  COLLECTION_TYPES,
  type CollectionType,
  ENTITY_PROPERTIES,
  type EntityRole,
  type Kind,
  type KindRule,
  MAX_ALIASES,
  MAX_CAST,
  MAX_ENTITIES_PER_ROLE,
  MAX_TITLE_LENGTH,
  MEMBERSHIP_PROPERTIES,
  RELATION_PROPERTIES,
  type RelationType,
  RULES,
  SEASON_TYPES,
  TITLE_LANGUAGES,
} from "./rules";
import { tagSlugs } from "./tags";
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
  valueClaims,
  type WikidataEntity,
} from "./wikidata";

/** ISO codes for the language and country entities that works point at. */
export interface Refs {
  languages: Record<string, string>;
  countries: Record<string, string>;
}

/** Where Wikidata says what a work is about, how it is made and who it is for; its type says "animated" and "short". */
const TAG_PROPERTIES = [
  P.INSTANCE_OF,
  P.GENRE,
  P.GAME_MODE,
  P.COLOR,
  P.HAS_CHARACTERISTIC,
  P.FORM_OF_CREATIVE_WORK,
];

export interface ClassifiedWork {
  wikidataId: string;
  /** How it is tracked. */
  kind: Kind;
  /** What people see: the kind, or "anime" for a series or movie that is one. */
  type: WorkType;
  /** Finer than the type: "ova", "ep", "manhwa"… */
  format: string | null;
  /** Pornography by type or genre; kept out of lists of related titles. */
  isAdult: boolean;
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
  endPrecision: DatePrecision | null;
  episodeCount: number | null;
  seasonCount: number | null;
  /** Comics and light novels: how many volumes Wikidata counts. */
  volumeCount: number | null;
  countries: string[];
  /** Games: canonical platform slugs. */
  platforms: string[];
  /** Genre slugs (see genres.ts). */
  genres: string[];
  /** Theme, style and audience slugs (see tags.ts). */
  tags: string[];
  /** Games: age ratings as "board:rating" ("esrb:t", "pegi:12"). */
  ageRatings: string[];
  /** File name of the logo on Wikimedia Commons. */
  logo: string | null;
  sitelinks: number;
  wikidataRevision: number | null;
  titles: { language: string; title: string; isAlias: boolean }[];
  externalIds: { source: string; value: string }[];
  /** Collections this work belongs to, with its position where Wikidata gives one. */
  collections: { id: string; ordinal: number | null }[];
  /** Links to other works, by Wikidata id; the other work may not be in the catalog. */
  relations: { type: RelationType; to: string }[];
  /** Director, creator, cast, companies, broadcaster, subjects and places, by Wikidata id. */
  entities: { role: EntityRole; to: string }[];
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
  startPrecision: DatePrecision | null;
  wikidataRevision: number | null;
}

/** A series, franchise or universe that works belong to. Not a work. */
export interface ClassifiedCollection {
  kind: "collection";
  wikidataId: string;
  type: CollectionType;
  title: string;
  description: string | null;
  /** Other names, abbreviations included ("LotR"). */
  aliases: string[];
  sitelinks: number;
  wikidataRevision: number | null;
}

/** What the classified file holds, one per line. */
export type Classified = ClassifiedWork | ClassifiedSeason | ClassifiedCollection;

export type Classification =
  | { ok: true; item: Classified }
  | { ok: false; wikidataId: string; rule: string; detail?: string };

export const isSeason = (item: Classified): item is ClassifiedSeason => item.kind === "season";
export const isCollection = (item: Classified): item is ClassifiedCollection =>
  item.kind === "collection";
export const isWork = (item: Classified): item is ClassifiedWork =>
  !isSeason(item) && !isCollection(item);

const typeOf = (rule: KindRule, anime: boolean, ids: { source: string }[]): WorkType =>
  anime || ids.some((id) => rule.animeSources.includes(id.source))
    ? "anime"
    : (rule.type ?? rule.kind);

/** An anime movie is a film, since its type says anime of a series and a movie alike. */
const formatOf = (rule: KindRule, type: WorkType, format: string | null): string | null =>
  format ?? (type === "anime" && rule.kind === "movie" ? "film" : null);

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

    const title = bestTitle(entity, refs);
    if (!title) return reject("no_title");

    const externalIds = Object.entries(rule.externalIds).flatMap(([source, property]) =>
      strings(entity, property).map((value) => ({ source, value })),
    );
    const sitelinks = Object.keys(entity.sitelinks ?? {}).length;
    // v1's quality gate: something outside Wikidata has to know this work exists.
    if (sitelinks === 0 && externalIds.length === 0) return reject("no_presence");
    const required = rule.require;
    if (required && !externalIds.some((id) => required.sources.includes(id.source))) {
      return reject(required.reason);
    }

    const unresolved: string[] = [];
    const countries = codes(entity, P.COUNTRY_OF_ORIGIN, (qid) => refs.countries[qid], unresolved);
    const platforms =
      rule.kind === "game"
        ? codes(entity, P.PLATFORM, (qid) => PLATFORM_SLUGS.get(qid), unresolved)
        : [];

    const original = originalTitle(entity, title, refs, unresolved);
    // Series say when they started airing far more often than when they were "published".
    const runs = rule.episodic || rule.serial;
    const release = runs
      ? earlier(earliestDate(entity, P.PUBLICATION_DATE), earliestDate(entity, P.START_TIME))
      : earliestDate(entity, P.PUBLICATION_DATE);
    const end = runs ? latestDate(entity, P.END_TIME) : null;
    const type = typeOf(rule, matched.anime, externalIds);

    return {
      ok: true,
      item: {
        wikidataId: entity.id,
        kind: rule.kind,
        type,
        format: formatOf(rule, type, matched.format),
        isAdult: [...types, ...entityIds(entity, P.GENRE)].some((id) => ADULT_TYPES.has(id)),
        title,
        originalTitle: original.title,
        originalLanguage: original.language,
        description: entity.descriptions?.en?.value ?? null,
        releaseDate: release?.date ?? null,
        releasePrecision: release?.precision ?? null,
        runtimeMinutes: durationMinutes(entity, P.DURATION),
        endDate: end?.date ?? null,
        endPrecision: end?.precision ?? null,
        episodeCount: rule.episodic ? count(entity, P.EPISODE_COUNT) : null,
        seasonCount: rule.episodic ? count(entity, P.SEASON_COUNT) : null,
        volumeCount: rule.serial ? volumes(entity) : null,
        countries,
        platforms,
        genres: genreSlugs(entityIds(entity, P.GENRE)),
        tags: tagSlugs(TAG_PROPERTIES.flatMap((property) => entityIds(entity, property))),
        ageRatings: ageRatings(entity),
        logo: strings(entity, P.LOGO_IMAGE)[0] ?? null,
        sitelinks,
        wikidataRevision: entity.lastrevid ?? null,
        titles: collectTitles(entity),
        externalIds,
        collections: memberships(entity),
        relations: relations(entity),
        entities: entities(entity),
        unresolved,
      },
    };
  }

  if (types.some((type) => SEASON_TYPES.includes(type))) return classifySeason(entity, reject);
  const collectionType = types.map((type) => COLLECTION_TYPES[type]).find(Boolean);
  if (collectionType) return classifyCollection(entity, collectionType, reject);
  return lastReason;
}

/** The collections a work says it is part of; its position comes with "part of the series". */
function memberships(entity: WikidataEntity): ClassifiedWork["collections"] {
  const out = new Map<string, number | null>();
  for (const property of MEMBERSHIP_PROPERTIES) {
    for (const claim of valueClaims(entity, property)) {
      const target = claim.mainsnak.datavalue;
      if (target?.type !== "wikibase-entityid" || target.value.id === entity.id) continue;
      const qualifier = claim.qualifiers?.[P.SERIES_ORDINAL]?.[0]?.datavalue;
      const text = qualifier?.type === "string" ? qualifier.value.trim() : "";
      const ordinal = /^\d{1,4}$/.test(text) ? Number.parseInt(text, 10) : null;
      out.set(target.value.id, out.get(target.value.id) ?? ordinal);
    }
  }
  return [...out].map(([id, ordinal]) => ({ id, ordinal }));
}

function relations(entity: WikidataEntity): ClassifiedWork["relations"] {
  const out: ClassifiedWork["relations"] = [];
  for (const [property, type] of Object.entries(RELATION_PROPERTIES)) {
    for (const to of entityIds(entity, property)) {
      if (to !== entity.id) out.push({ type, to });
    }
  }
  return out;
}

function ageRatings(entity: WikidataEntity): string[] {
  return [
    ...new Set(
      Object.entries(AGE_RATINGS).flatMap(([property, ratings]) =>
        entityIds(entity, property).flatMap((id) => ratings[id] ?? []),
      ),
    ),
  ];
}

function entities(entity: WikidataEntity): ClassifiedWork["entities"] {
  return Object.entries(ENTITY_PROPERTIES).flatMap(([property, role]) =>
    entityIds(entity, property)
      .slice(0, role === "cast" || role === "voice" ? MAX_CAST : MAX_ENTITIES_PER_ROLE)
      .map((to) => ({ role, to })),
  );
}

function classifyCollection(
  entity: WikidataEntity,
  type: CollectionType,
  reject: (rule: string, detail?: string) => Classification,
): Classification {
  const title = bestTitle(entity);
  if (!title) return reject("no_title");
  return {
    ok: true,
    item: {
      kind: "collection",
      wikidataId: entity.id,
      type,
      title,
      description: entity.descriptions?.en?.value ?? null,
      aliases: collectTitles(entity)
        .map((t) => t.title)
        .filter((t) => t !== title),
      sitelinks: Object.keys(entity.sitelinks ?? {}).length,
      wikidataRevision: entity.lastrevid ?? null,
    },
  };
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

/** "Number of parts" counts verses, chapters and issues too; only a count in volumes is one. */
const VOLUME_UNITS = new Set(["Q1238720", "Q125632018"]); // volume, manga volume

function volumes(entity: WikidataEntity): number | null {
  for (const claim of bestClaims(entity, P.PART_COUNT)) {
    const dv = claim.mainsnak.datavalue;
    if (dv?.type !== "quantity") continue;
    if (!VOLUME_UNITS.has(dv.value.unit.slice(dv.value.unit.lastIndexOf("/") + 1))) continue;
    const amount = Number.parseFloat(dv.value.amount);
    if (Number.isInteger(amount) && amount > 0 && amount < 10_000) return amount;
  }
  return null;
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
    const start = earlier(
      earliestDate(entity, P.START_TIME),
      earliestDate(entity, P.PUBLICATION_DATE),
    );
    return {
      ok: true,
      item: {
        kind: "season",
        wikidataId: entity.id,
        seriesWikidataId: series.value.id,
        number: Number.parseInt(ordinal, 10),
        title: bestTitle(entity),
        episodeCount: count(entity, P.EPISODE_COUNT),
        startDate: start?.date ?? null,
        startPrecision: start?.precision ?? null,
        wikidataRevision: entity.lastrevid ?? null,
      },
    };
  }
  return reject("season_without_series");
}

type KindMatch =
  | { ok: true; format: string | null; anime: boolean }
  | { ok: false; rule: string; detail?: string };

function matchKind(entity: WikidataEntity, types: string[], rule: KindRule): KindMatch {
  for (const type of types) {
    const reason = rule.exclude[type];
    if (reason) return { ok: false, rule: reason, detail: type };
  }

  const episodic = isEpisodic(entity);
  const episodicType = types.find((t) => rule.episodicTypes.includes(t));
  const alone = rule.acceptAlone ?? {};
  // What belongs to a season is an episode, whatever its type ("A Benihana Christmas").
  const onlyOurs =
    entityIds(entity, P.SEASON).length === 0 &&
    types.every((t) => rule.accept[t] || rule.acceptIfNotEpisodic[t] || alone[t]);
  const whole = rule.acceptUnnumbered ?? {};
  const numbered = memberships(entity).some(({ ordinal }) => ordinal !== null);
  const accepted = types.filter(
    (t) => rule.accept[t] || (!numbered && whole[t]) || (onlyOurs && !episodic && alone[t]),
  );
  const conditional = types.filter((t) => rule.acceptIfNotEpisodic[t]);
  const forms = entityIds(entity, P.FORM_OF_CREATIVE_WORK);
  const byForm = types.flatMap((t) => {
    const allowed = rule.acceptWithForm?.[t];
    return allowed ? forms.flatMap((form) => allowed[form] ?? []) : [];
  });

  if (accepted.length === 0 && conditional.length === 0 && byForm.length === 0) {
    // A broad type with a form outside the rule's: say so, since "no accepted type" would hide it.
    if (types.some((t) => rule.acceptWithForm?.[t])) {
      return { ok: false, rule: "form_not_accepted", detail: forms.join(",") };
    }
    if (types.some((t) => whole[t])) return { ok: false, rule: "numbered_part" };
    if (types.some((t) => alone[t])) {
      return { ok: false, rule: episodic ? "is_series" : "not_alone", detail: types.join(",") };
    }
    return { ok: false, rule: "no_accepted_type" };
  }
  // Typed as both film and series: episodes or seasons decide (v1's rule).
  if (episodicType && (episodic || accepted.length === 0)) {
    return { ok: false, rule: "is_series", detail: episodicType };
  }
  if (accepted.length === 0 && byForm.length === 0 && episodic) {
    return { ok: false, rule: "is_series", detail: conditional[0] };
  }

  const traits = [
    ...accepted.map((t) => rule.accept[t] ?? whole[t] ?? alone[t]),
    ...conditional.map((t) => rule.acceptIfNotEpisodic[t]),
    ...byForm,
    ...forms.flatMap((form) => rule.forms?.[form] ?? []),
  ];
  const ordered = rule.formatOrder?.find((format) => traits.some((t) => t.format === format));
  return {
    ok: true,
    // "short" outranks "tv_film" when an entity carries both, and "program" is only for
    // items with no more specific type.
    format:
      ordered ??
      traits.find((t) => t.format === "short")?.format ??
      traits.find((t) => t.format && t.format !== "program")?.format ??
      (traits.every((t) => t.format === "program") ? "program" : null),
    anime: traits.some((t) => t.anime),
  };
}

function isEpisodic(entity: WikidataEntity): boolean {
  const episodes = firstQuantity(entity, P.EPISODE_COUNT);
  const seasons = firstQuantity(entity, P.SEASON_COUNT);
  return (episodes !== null && episodes > 1) || (seasons !== null && seasons > 0);
}

/**
 * English label, then the language-neutral label, then the work's own title claim (from v1).
 * A work with none of those is still a work: it takes the label in the language it was made
 * in, then the first label in a language we keep, so a manga known only by its Japanese name
 * is in the catalog under that name.
 */
function bestTitle(entity: WikidataEntity, refs?: Refs): string | null {
  const labels = entity.labels ?? {};
  const languageQid = entityIds(entity, P.ORIGINAL_LANGUAGE)[0];
  const ownLanguage = languageQid ? refs?.languages[languageQid] : undefined;
  const title =
    labels.en?.value ??
    labels.mul?.value ??
    monolingualText(entity, P.TITLE)?.text ??
    (ownLanguage ? labels[ownLanguage]?.value : undefined) ??
    TITLE_LANGUAGES.map((language) => labels[language]?.value).find(Boolean) ??
    Object.keys(labels)
      .sort()
      .map((language) => labels[language]?.value)
      .find(Boolean) ??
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
