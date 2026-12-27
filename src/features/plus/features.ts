/**
 * The feature flags, kept by the server: what is for everyone, and what comes with Plus. To open
 * or close a feature, change its word here.
 *
 * What hands out a feature's data starts with `requireFeature` (plus.access.ts), so nobody gets it
 * by asking around the page. The page is told the answer for this person, `auth.can`, and uses it
 * only to draw a lock or lead to the plans. It never works one out.
 */

import type { SoundPack } from "~/lib/sound-packs";
import type { Theme } from "~/lib/themes";

export type Feature = "stats" | "year" | `theme:${Theme}` | `sounds:${SoundPack}`;
export const FEATURES: Record<Feature, "free" | "plus"> = {
  stats: "plus",
  year: "plus",
  "theme:dark": "free",
  "theme:light": "free",
  "theme:paper": "plus",
  "theme:midnight": "plus",
  "theme:forest": "plus",
  "sounds:default": "free",
  "sounds:retro": "plus",
  "sounds:pen": "plus",
  "sounds:porcelain": "plus",
};

/**
 * Plus features that are for everyone until a moment, and close again by themselves after it. The
 * year in review: through January 2027, to the end of the 31st in every time zone.
 */
export const FREE_UNTIL: Partial<Record<Feature, string>> = {
  year: "2027-02-01T12:00:00Z",
};

/** Whether everyone has a feature at a moment, with or without Plus. */
export function isFree(feature: Feature, now: Date = new Date()): boolean {
  const until = FREE_UNTIL[feature];
  return FEATURES[feature] === "free" || (until !== undefined && now < new Date(until));
}

export type Can = Record<Feature, boolean>;

/** What someone can use, with or without Plus. */
export const canWith = (plus: boolean, now: Date = new Date()): Can =>
  Object.fromEntries(
    (Object.keys(FEATURES) as Feature[]).map((feature) => [feature, plus || isFree(feature, now)]),
  ) as Can;

/** What the server says instead of the data of a feature someone does not have. */
export const NEEDS_PLUS = "NEEDS_PLUS";
