import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { requireAuth } from "~/features/auth/auth.session";
import { getPublicUrl } from "~/lib/env";
import { m } from "~/paraglide/messages";
import { isSelling, offersNow, openCheckout, openPortal, plansOnSale } from "./creem";
import { isFree } from "./features";
import { PLANS } from "./plus";
import { currentPurchase } from "./plus.data";

/** The plans to pick from (without a price, and not for sale, until Creem is set up), and mine. */
export const getMyPlus = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  const [offers, mine] = await Promise.all([offersNow(), currentPurchase(getDb(), userId)]);
  return {
    selling: isSelling(),
    /** The year in review is everyone's for now (FREE_UNTIL in features.ts). */
    yearIsFree: isFree("year"),
    offers: isSelling() ? offers : PLANS.map((plan) => ({ plan, price: null, currency: "" })),
    mine: mine && {
      plan: mine.plan,
      until: mine.paidUntil?.toISOString().slice(0, 10) ?? null,
      ending: mine.ending,
    },
  };
});

/** Whether anything is for sale, for the pages anyone can read. */
export const isPlusOnSale = createServerFn({ method: "GET" }).handler(() => isSelling());

/** The address of a checkout for one plan. */
export const buyPlus = createServerFn({ method: "POST" })
  .validator(z.object({ plan: z.enum(PLANS) }))
  .handler(async ({ data: { plan } }): Promise<string> => {
    const { userId } = await requireAuth();
    if (!plansOnSale().includes(plan)) throw new Error(m.that_plan_is_not_on_sale());
    if (await currentPurchase(getDb(), userId)) throw new Error(m.you_have_plus_already());
    return openCheckout(plan, userId, `${getPublicUrl()}/plus?paid=true`);
  });

/** The address where this person sees receipts, changes the card and cancels. */
export const managePlus = createServerFn({ method: "POST" }).handler(async (): Promise<string> => {
  const { userId } = await requireAuth();
  const mine = await currentPurchase(getDb(), userId);
  if (!mine) throw new Error(m.you_do_not_have_plus());
  return openPortal(mine.customerId);
});
