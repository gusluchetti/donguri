/**
 * Dates known only as far as their precision says. The database stores a full date with the
 * unknown month or day as 01, next to a precision column; the two are only ever read together,
 * here, so a page cannot print "1 January" for a title known only by its year.
 */
export type DatePrecision = "year" | "month" | "day";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A month by its short name, from 1: "Mar". */
export const monthName = (month: number): string => MONTHS[month - 1];

/** "2008", "Feb 2008" or "Feb 17, 2008": as much of an ISO date as its precision vouches for. */
export function formatPartialDate(date: string, precision: DatePrecision): string {
  const [year, month, day] = date.split("-");
  if (precision === "year" || !month) return year;
  const name = MONTHS[Number(month) - 1];
  return precision === "month" || !day ? `${name} ${year}` : `${name} ${Number(day)}, ${year}`;
}

/** The precision of a date written only as far as it is known: "2008", "2008-02", "2008-02-17". */
export function writtenPrecision(text: string): DatePrecision {
  return (["year", "month", "day"] as const)[Math.min(text.split("-").length, 3) - 1];
}

/** A date written only as far as it is known, for display. */
export const formatWrittenDate = (text: string): string =>
  formatPartialDate(text, writtenPrecision(text));

/** The year is real at every precision. */
export const yearOf = (date: string | null): number | null =>
  date ? Number.parseInt(date.slice(0, 4), 10) : null;
