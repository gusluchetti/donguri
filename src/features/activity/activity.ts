/** Days on which a catalog changed: the runs they make, and the year's grid they fill. */
import { m } from "~/paraglide/messages";

/** A day as "2026-03-04", and how many changes it had. */
export type ActiveDay = readonly [day: string, changes: number];

export interface Streak {
  /** Days in a row up to today, or up to yesterday while today has nothing yet. */
  now: number;
  longest: number;
  /** Whether today counts already. */
  today: boolean;
}

const DAY = 86_400_000;
const numberOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
const dayAt = (number: number) => new Date(number * DAY).toISOString().slice(0, 10);

/** The day it is somewhere: the zone's name comes from the browser, and an odd one means UTC. */
export function dayIn(zone: string | null | undefined, at: Date = new Date()): string {
  try {
    // Sweden writes its dates the way we store them.
    return new Intl.DateTimeFormat("sv-SE", { timeZone: zone || "UTC" }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** The runs of days in a row, oldest first. `days` is sorted, each day once. */
function runs(days: readonly string[]): { end: number; length: number }[] {
  const found: { end: number; length: number }[] = [];
  for (const number of days.map(numberOf)) {
    const last = found.at(-1);
    if (last?.end === number - 1) {
      last.end = number;
      last.length++;
    } else found.push({ end: number, length: 1 });
  }
  return found;
}

/** A day missed ends a streak; today is not missed until it is over. */
export function streakOf(days: readonly string[], today: string): Streak {
  const all = runs(days);
  const last = all.at(-1);
  const now = numberOf(today);
  return {
    now: last && last.end >= now - 1 ? last.length : 0,
    longest: Math.max(0, ...all.map((run) => run.length)),
    today: !!last && last.end >= now,
  };
}

/**
 * The last 53 weeks as columns of seven, Sunday first, up to `today`: the last column has
 * the days of this week so far.
 */
export function yearGrid(days: readonly ActiveDay[], today: string): ActiveDay[][] {
  const changes = new Map(days);
  const end = numberOf(today);
  // 1970-01-01, day 0, was a Thursday.
  const sunday = end - ((((end + 4) % 7) + 7) % 7);
  return Array.from({ length: 53 }, (_, week) =>
    Array.from({ length: week < 52 ? 7 : end - sunday + 1 }, (_, weekday) => {
      const day = dayAt(sunday - (52 - week) * 7 + weekday);
      return [day, changes.get(day) ?? 0] as const;
    }),
  );
}

/** How full a day is drawn: 0 for nothing, then four steps. */
export const heatOf = (changes: number): 0 | 1 | 2 | 3 | 4 =>
  changes === 0 ? 0 : changes < 3 ? 1 : changes < 6 ? 2 : changes < 11 ? 3 : 4;

/** "5 days in a row". */
export const daysInARow = (days: number) => m.days_in_a_row({ count: days });
