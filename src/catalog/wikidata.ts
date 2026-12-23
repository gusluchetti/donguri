/**
 * Wikidata entity shape (as returned by the dump and by wbgetentities) and small readers for it.
 * Pure functions only: nothing here touches the network or the database.
 */
import type { DatePrecision } from "~/lib/partial-date";

export interface WikidataEntity {
  id: string;
  type: string;
  lastrevid?: number;
  labels?: Record<string, { language: string; value: string }>;
  descriptions?: Record<string, { language: string; value: string }>;
  aliases?: Record<string, { language: string; value: string }[]>;
  claims?: Record<string, Claim[]>;
  sitelinks?: Record<string, unknown>;
}

export interface Snak {
  snaktype: "value" | "novalue" | "somevalue";
  datavalue?: DataValue;
}

export interface Claim {
  rank: "preferred" | "normal" | "deprecated";
  mainsnak: Snak;
  /** Kept only where a stage reads them (see `slim`). */
  qualifiers?: Record<string, Snak[]>;
}

export type DataValue =
  | { type: "string"; value: string }
  | { type: "wikibase-entityid"; value: { id: string } }
  | { type: "time"; value: { time: string; precision: number } }
  | { type: "quantity"; value: { amount: string; unit: string } }
  | { type: "monolingualtext"; value: { text: string; language: string } };

export const P = {
  INSTANCE_OF: "P31",
  GENRE: "P136",
  GAME_MODE: "P404",
  COLOR: "P462",
  HAS_CHARACTERISTIC: "P1552",
  FORM_OF_CREATIVE_WORK: "P7937",
  TITLE: "P1476",
  ORIGINAL_LANGUAGE: "P364",
  COUNTRY_OF_ORIGIN: "P495",
  PUBLICATION_DATE: "P577",
  START_TIME: "P580",
  END_TIME: "P582",
  PART_OF_SERIES: "P179",
  SERIES_ORDINAL: "P1545",
  SEASON: "P4908",
  PLATFORM: "P400",
  DURATION: "P2047",
  LOGO_IMAGE: "P154",
  EPISODE_COUNT: "P1113",
  SEASON_COUNT: "P2437",
  PART_COUNT: "P2635",
  ISO_639_1: "P218",
  ISO_639_3: "P220",
  ISO_3166_3: "P773",
  ISO_3166_1_ALPHA_2: "P297",
} as const;

/** Claims that carry a value and are not deprecated, preferred rank first. */
export function valueClaims(entity: WikidataEntity, property: string): Claim[] {
  const claims = (entity.claims?.[property] ?? []).filter(
    (c) => c.rank !== "deprecated" && c.mainsnak.snaktype === "value" && c.mainsnak.datavalue,
  );
  return claims.sort((a, b) => Number(b.rank === "preferred") - Number(a.rank === "preferred"));
}

/**
 * Wikidata's own notion of the current truth: the preferred claims when any exist, otherwise
 * the normal ones.
 */
export function bestClaims(entity: WikidataEntity, property: string): Claim[] {
  const claims = valueClaims(entity, property);
  const preferred = claims.filter((c) => c.rank === "preferred");
  return preferred.length > 0 ? preferred : claims;
}

type ValueOf<T> = Extract<DataValue, { type: T }>["value"];

/** The best-ranked values of a property that are of one type. */
function bestValues<T extends DataValue["type"]>(
  entity: WikidataEntity,
  property: string,
  type: T,
): ValueOf<T>[] {
  const values = bestClaims(entity, property).map((claim) => claim.mainsnak.datavalue);
  return values.filter((dv) => dv?.type === type).map((dv) => dv?.value as ValueOf<T>);
}

export function entityIds(entity: WikidataEntity, property: string): string[] {
  const ids: string[] = [];
  for (const claim of valueClaims(entity, property)) {
    const dv = claim.mainsnak.datavalue;
    if (dv?.type === "wikibase-entityid" && !ids.includes(dv.value.id)) ids.push(dv.value.id);
  }
  return ids;
}

export function strings(entity: WikidataEntity, property: string): string[] {
  const out: string[] = [];
  for (const claim of valueClaims(entity, property)) {
    const dv = claim.mainsnak.datavalue;
    if (dv?.type === "string" && !out.includes(dv.value)) out.push(dv.value);
  }
  return out;
}

export function firstQuantity(entity: WikidataEntity, property: string): number | null {
  for (const { amount } of bestValues(entity, property, "quantity")) {
    const n = Number.parseFloat(amount);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

export function monolingualText(
  entity: WikidataEntity,
  property: string,
): { text: string; language: string } | null {
  return bestValues(entity, property, "monolingualtext")[0] ?? null;
}

export type { DatePrecision };
export interface PartialDate {
  /** ISO date; unknown month or day is stored as 01. */
  date: string;
  precision: DatePrecision;
}

/**
 * Wikidata time precision: 9 = year, 10 = month, 11 = day. Coarser values are not a date.
 * Wikidata does not check the calendar, so a day or month that does not exist (31 April,
 * month 00) is dropped and the date kept as far as it is real.
 */
export function parseTime(value: { time: string; precision: number }): PartialDate | null {
  if (value.precision < 9) return null;
  const match = value.time.match(/^\+(\d{4})-(\d{2})-(\d{2})T/);
  if (!match) return null;
  const [, year, month, day] = match;
  if (year === "0000") return null;
  const m = Number(month);
  if (value.precision === 9 || m < 1 || m > 12) return { date: `${year}-01-01`, precision: "year" };
  const d = Number(day);
  // Day 0 of the next month is the last day of this one.
  const daysInMonth = new Date(Date.UTC(Number(year), m, 0)).getUTCDate();
  if (value.precision === 10 || d < 1 || d > daysInMonth) {
    return { date: `${year}-${month}-01`, precision: "month" };
  }
  return { date: `${year}-${month}-${day}`, precision: "day" };
}

const dates = (entity: WikidataEntity, property: string): PartialDate[] =>
  bestValues(entity, property, "time").flatMap((value) => parseTime(value) ?? []);

/** Earliest date among the best-ranked claims of a property. */
export function earliestDate(entity: WikidataEntity, property: string): PartialDate | null {
  let earliest: PartialDate | null = null;
  for (const parsed of dates(entity, property)) {
    if (!earliest || parsed.date < earliest.date) earliest = parsed;
    // Same instant, finer precision wins (1999 vs 1999-01-01).
    else if (parsed.date === earliest.date && rank(parsed) > rank(earliest)) earliest = parsed;
  }
  return earliest;
}

/** Latest date among the best-ranked claims of a property. */
export function latestDate(entity: WikidataEntity, property: string): PartialDate | null {
  let latest: PartialDate | null = null;
  for (const parsed of dates(entity, property)) {
    if (!latest || parsed.date > latest.date) latest = parsed;
  }
  return latest;
}

function rank(d: PartialDate): number {
  return d.precision === "day" ? 2 : d.precision === "month" ? 1 : 0;
}

const UNIT_TO_MINUTES: Record<string, number> = {
  Q7727: 1, // minute
  Q11574: 1 / 60, // second
  Q25235: 60, // hour
};

/** Duration in whole minutes, converted from whatever unit Wikidata recorded. */
export function durationMinutes(entity: WikidataEntity, property: string): number | null {
  for (const value of bestValues(entity, property, "quantity")) {
    const amount = Number.parseFloat(value.amount);
    const factor = UNIT_TO_MINUTES[value.unit.split("/").pop() ?? ""];
    if (Number.isNaN(amount) || factor === undefined) continue;
    const minutes = Math.round(amount * factor);
    if (minutes > 0) return minutes;
  }
  return null;
}
