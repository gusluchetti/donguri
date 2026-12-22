import { language } from "./language";

const daysSince = (then: Date | string, now: Date) =>
  Math.floor((now.getTime() - new Date(then).getTime()) / 86_400_000);

/** How long since a day, in plain words: "today", "5 days", "3 weeks", "14 months", "2 years". */
export function howLong(then: Date | string, now: Date = new Date()): string {
  const days = daysSince(then, now);
  const span = (n: number, unit: string) =>
    new Intl.NumberFormat(language(), { style: "unit", unit, unitDisplay: "long" }).format(n);
  if (days < 1) return relativeDay(then, now);
  if (days < 14) return span(days, "day");
  if (days < 61) return span(Math.floor(days / 7), "week");
  if (days < 730) return span(Math.floor(days / 30.44), "month");
  return span(Math.floor(days / 365.25), "year");
}

/** How long ago a day was, in plain words: "today", "yesterday", "5 days ago", "3 months ago". */
export function relativeDay(then: Date | string, now: Date = new Date()): string {
  const days = daysSince(then, now);
  const ago = (n: number, unit: Intl.RelativeTimeFormatUnit) =>
    new Intl.RelativeTimeFormat(language(), {
      numeric: n < 2 && unit === "day" ? "auto" : "always",
    })
      // Minus nought would be "0 days ago".
      .format(n === 0 ? 0 : -n, unit);
  if (days < 14) return ago(Math.max(days, 0), "day");
  if (days < 61) return ago(Math.floor(days / 7), "week");
  if (days < 365) return ago(Math.floor(days / 30.44), "month");
  return ago(Math.floor(days / 365.25) || 1, "year");
}
