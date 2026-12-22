/**
 * The feature flags, kept by the server: what is for everyone, and what comes with Plus. To open
 * or close a feature, change its word here.
 *
 * What hands out a feature's data starts with `requireFeature` (plus.access.ts), so nobody gets it
 * by asking around the page. The page is told the answer for this person, `auth.can`, and uses it
 * only to draw a lock or lead to the plans. It never works one out.
 */
import { DEFAULT_DISPLAY, type Display } from "~/features/display/display";
import type { Theme } from "~/features/display/themes";
import type { SoundPack } from "~/lib/sound-packs";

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

export type Can = Record<Feature, boolean>;

/** What someone can use, with or without Plus. */
export const canWith = (plus: boolean): Can =>
  Object.fromEntries(
    Object.entries(FEATURES).map(([feature, who]) => [feature, plus || who === "free"]),
  ) as Can;

/** Someone's display choices, with the looks they cannot use put back to the usual ones. */
export const allowedLooks = (display: Display, can: Can): Display => ({
  ...display,
  theme: can[`theme:${display.theme}`] ? display.theme : DEFAULT_DISPLAY.theme,
  sounds: can[`sounds:${display.sounds}`] ? display.sounds : DEFAULT_DISPLAY.sounds,
});

/** What the server says instead of the data of a feature someone does not have. */
export const NEEDS_PLUS = "NEEDS_PLUS";
