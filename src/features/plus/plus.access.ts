/** Plus on the server: who has it, what a message from Creem does, and closing an account. */
import { getDb } from "~/db";
import { requireAuth, type SessionData } from "~/features/auth/auth.session";
import { log } from "~/lib/logger";
import { cancelNow, isSelling, isSigned, readEvent } from "./creem";
import { type Can, canWith, type Feature, NEEDS_PLUS } from "./features";
import { applyChange, currentPurchase, openSubscriptions } from "./plus.data";

/** Whether someone has the extras. Before anything is for sale, that is nobody. */
export const hasPlus = async (userId: string): Promise<boolean> =>
  (await currentPurchase(getDb(), userId)) !== null;

/** What someone can use now. */
export const canOf = async (userId: string): Promise<Can> => canWith(await hasPlus(userId));

/**
 * The signed-in person, if they have the feature. Every server function that gives out what a
 * feature is made of starts with this.
 */
export async function requireFeature(feature: Feature): Promise<SessionData> {
  const session = await requireAuth();
  if (!(await canOf(session.userId))[feature]) throw new Error(NEEDS_PLUS);
  return session;
}

/** Creem's messages, at /api/creem. Any answer but a 2xx has it send the message again. */
export async function creemWebhook(request: Request): Promise<Response> {
  if (request.method !== "POST" || !isSelling()) return new Response("Not found", { status: 404 });
  const body = await request.text();
  if (!isSigned(body, request.headers.get("creem-signature"))) {
    return new Response("Bad signature", { status: 401 });
  }
  const change = readEvent(body);
  if (change && !(await applyChange(getDb(), change))) {
    log.warn("creem", `a "${change.type}" for a purchase not known here`);
    return new Response("Unknown purchase", { status: 409 });
  }
  return new Response("ok");
}

/** Before an account goes: nobody is charged for one that is not there. Throws when it cannot. */
export async function stopCharging(userId: string): Promise<void> {
  for (const id of await openSubscriptions(getDb(), userId)) await cancelNow(id);
}
