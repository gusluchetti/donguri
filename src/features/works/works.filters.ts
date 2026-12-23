/**
 * What a list of titles can be narrowed by, the same on the search page and in a catalog: how
 * it is written in the address, and which of a person's own titles pass. In the database it is
 * `narrowed` in works.data.ts.
 */

import * as z from "zod/mini";
import type { EntryStatus } from "~/db/words";
import { WORK_TYPES, type WorkType } from "~/db/words";
import { STATUS_ORDER } from "~/features/entries/entries.tracking";
import { m } from "~/paraglide/messages";

/** From one number to another, both counted in; an open end is null. */
export type Span = [from: number | null, to: number | null];

export interface Filters {
  type?: WorkType;
  /** Slugs: a title has to have every one. */
  genres: string[];
  years: Span | null;
  ratings: Span | null;
  status?: EntryStatus;
}

/** "horror.drama" */
const GENRES = /^[a-z][a-z-]*(\.[a-z][a-z-]*){0,9}$/;
/** "2020-2024", "2020-", "-1999" or "2020", which the address may hold as a number. */
const SPAN = /^(\d{0,4})(-?)(\d{0,4})$/;

/** The part of a page's address that holds the filters. Anything unreadable is no filter. */
export const filterSearch = {
  type: z.catch(z.optional(z.enum(WORK_TYPES)), undefined),
  genre: z.catch(z.optional(z.string().check(z.regex(GENRES))), undefined),
  year: z.catch(z.optional(z.union([z.string().check(z.regex(SPAN)), z.int()])), undefined),
  rating: z.catch(z.optional(z.union([z.string().check(z.regex(SPAN)), z.int()])), undefined),
  status: z.catch(z.optional(z.enum(STATUS_ORDER)), undefined),
};
export interface FilterSearch {
  type?: WorkType;
  genre?: string;
  year?: string | number;
  rating?: string | number;
  status?: EntryStatus;
}

/** The same as `listWorks` takes it. */
const span = z.nullable(z.tuple([z.nullable(z.int()), z.nullable(z.int())]));
export const filtersSchema = z.object({
  type: z.optional(z.enum(WORK_TYPES)),
  genres: z.array(z.string()).check(z.maxLength(10)),
  years: span,
  ratings: span,
  status: z.optional(z.enum(STATUS_ORDER)),
});

export function parseSpan(raw: string | number | undefined): Span | null {
  const parts = raw === undefined ? null : SPAN.exec(String(raw));
  if (!parts) return null;
  const [, from, dash, to] = parts;
  const number = (text: string) => (text === "" ? null : Number(text));
  const found: Span = dash ? [number(from), number(to)] : [number(from + to), number(from + to)];
  return found[0] === null && found[1] === null ? null : found;
}

/** A number where the address would read it as one, so it is not written in quotes. */
export function spanParam([from, to]: Span): string | number | undefined {
  if (from === null && to === null) return undefined;
  if (from === to) return from as number;
  if (from === null) return -(to as number) || `-${to}`;
  return `${from}-${to ?? ""}`;
}

/** "2020–2024", "From 2020", "To 1999", "2020". */
export function spanLabel([from, to]: Span): string {
  if (from === to) return String(from);
  if (from === null) return m.to_n({ n: String(to) });
  return to === null ? m.from_n({ n: String(from) }) : `${from}\u2013${to}`;
}

export function filtersFrom(search: FilterSearch): Filters {
  return {
    type: search.type,
    genres: search.genre?.split(".") ?? [],
    years: parseSpan(search.year),
    ratings: parseSpan(search.rating),
    status: search.status,
  };
}

/** The filters that have no place of their own on the page (a tab), taken off together. */
export const NO_FILTERS = { genre: undefined, year: undefined, rating: undefined } as const;

const within = (value: number | null, [from, to]: Span) =>
  value !== null && (from === null || value >= from) && (to === null || value <= to);

/** Whether one of a person's titles passes. The status is left to the catalog's tabs. */
export function passes(
  item: { type: string; genreIds: string[]; startYear: number | null; rating: number | null },
  { type, genres, years, ratings }: Filters,
): boolean {
  return (
    (!type || item.type === type) &&
    genres.every((genre) => item.genreIds.includes(genre)) &&
    (!years || within(item.startYear, years)) &&
    (!ratings || within(item.rating, ratings))
  );
}
