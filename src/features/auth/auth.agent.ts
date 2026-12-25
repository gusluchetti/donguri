import type { Agent } from "@atproto/api";
import { getOAuthClient } from "./auth.oauth";
import { endSession } from "./auth.session";

/** Detect AT Protocol TokenRefreshError (session deleted/revoked on PDS). */
export function isSessionExpired(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const { name, message } = err as { name?: string; message?: string };
  return (
    name === "TokenRefreshError" ||
    (typeof message === "string" && message.includes("session was deleted"))
  );
}

/** An agent acting as the user on their PDS. Signs the user out here if the PDS has. */
export async function getAuthenticatedAgent(did: string): Promise<Agent> {
  try {
    // Read only here: a megabyte and a half of code that most requests have no use for.
    const [{ Agent }, client] = await Promise.all([import("@atproto/api"), getOAuthClient()]);
    return new Agent(await client.restore(did));
  } catch (err) {
    if (isSessionExpired(err)) {
      console.warn("[auth] AT Protocol session expired, signing out");
      await endSession();
      throw new Error("SESSION_EXPIRED");
    }
    throw err;
  }
}
