/** Plus on the server: who has it, what a message from Creem does, and closing an account. */
import { getDb } from "~/db";
import { log } from "~/lib/logger";
import { cancelNow, isSelling, isSigned, readEvent } from "./creem";
import { applyChange, currentPurchase, openSubscriptions } from "./plus.data";

/** Whether someone has the extras: everyone does where nothing is for sale. */
export const hasPlus = async (userId: string): Promise<boolean> =>
  !isSelling() || (await currentPurchase(getDb(), userId)) !== null;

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
