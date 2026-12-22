/**
 * Dates known only as far as their precision says. The database stores a full date with the
 * unknown month or day as 01, next to a precision column; the two are only ever read together,
 * here, so a page cannot print "1 January" for a title known only by its year.
 */
import { language } from "./language";

export type DatePrecision = "year" | "month" | "day";

/** The parts of a date each precision writes. The day is read and written in UTC. */
const PARTS: Record<DatePrecision | "name", Intl.DateTimeFormatOptions> = {
  year: { year: "numeric" },
  month: { year: "numeric", month: "short" },
  day: { year: "numeric", month: "short", day: "numeric" },
  name: { month: "short" },
};
const formats = new Map<string, Intl.DateTimeFormat>();
function write(date: string, parts: keyof typeof PARTS): string {
  const key = `${language()} ${parts}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(language(), { ...PARTS[parts], timeZone: "UTC" });
    formats.set(key, format);
  }
  return format.format(new Date(`${date}T00:00:00Z`));
}

/** A month by its short name, from 1: "Mar". */
export const monthName = (month: number): string =>
  write(`2000-${String(month).padStart(2, "0")}-01`, "name");

/** "2008", "Feb 2008" or "Feb 17, 2008": as much of an ISO date as its precision vouches for. */
export function formatPartialDate(date: string, precision: DatePrecision): string {
  const [year, month, day] = date.split("-");
  if (precision === "year" || !month) return year;
  return write(`${year}-${month}-${day ?? "01"}`, day ? precision : "month");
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
