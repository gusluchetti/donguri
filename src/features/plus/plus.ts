/**
 * donguri Plus: what is paid for, and what is not. Tracking, import and export are free (issue
 * 203). Where nothing is for sale (no keys set, see creem.ts) the extras are locked, and the page
 * for Plus says "Soon".
 *
 * What comes with it is the list in features.ts, and the server asks it (plus.access.ts).
 */

import { language } from "~/lib/language";
import { m } from "~/paraglide/messages";

export const PLANS = ["yearly", "monthly", "lifetime"] as const;
export type Plan = (typeof PLANS)[number];

/** What a plan is called and how often it is paid. */
export const PLAN_WORDS: Record<Plan, { name: string; per: string }> = {
  yearly: {
    get name() {
      return m.yearly();
    },
    get per() {
      return m.a_year();
    },
  },
  monthly: {
    get name() {
      return m.monthly();
    },
    get per() {
      return m.a_month();
    },
  },
  lifetime: {
    get name() {
      return m.lifetime();
    },
    get per() {
      return m.once();
    },
  },
};

/** A price in a currency's smallest unit, written out: "$3", "$28.50". */
export function money(cents: number, currency: string): string {
  return new Intl.NumberFormat(language(), {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}
