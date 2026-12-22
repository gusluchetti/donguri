/**
 * donguri Plus: what is paid for, and what is not. Tracking, import, export and sync are free
 * for good (issue 203). Where nothing is for sale (no keys set, see creem.ts) everyone has it all.
 *
 * The one question to ask is `auth.plus`, on the session: whether this person has the extras.
 */
import { DEFAULT_DISPLAY, type Display } from "~/features/display/display";
import type { Theme } from "~/features/display/themes";
import type { SoundPack } from "~/lib/sound-packs";

export const PLANS = ["yearly", "monthly", "lifetime"] as const;
export type Plan = (typeof PLANS)[number];

/** What a plan is called and how often it is paid. */
export const PLAN_WORDS: Record<Plan, { name: string; per: string }> = {
  yearly: { name: "Yearly", per: "a year" },
  monthly: { name: "Monthly", per: "a month" },
  lifetime: { name: "Lifetime", per: "once" },
};

const FREE_THEMES: readonly Theme[] = ["dark", "light"];
const FREE_SOUNDS: readonly SoundPack[] = ["default"];
export const isFreeTheme = (theme: Theme) => FREE_THEMES.includes(theme);
export const isFreePack = (pack: SoundPack) => FREE_SOUNDS.includes(pack);

/** The display choices a person without the extras has: theirs, with the paid looks put back. */
export function freeLooks(display: Display): Display {
  return {
    ...display,
    theme: isFreeTheme(display.theme) ? display.theme : DEFAULT_DISPLAY.theme,
    sounds: isFreePack(display.sounds) ? display.sounds : DEFAULT_DISPLAY.sounds,
  };
}

/** A price in a currency's smallest unit, written out: "$3", "$28.50". */
export function money(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}
