/**
 * The second half of a write: the person's own PDS. Server-side only, and in a file of its own:
 * anything but a server function exported from a `*.functions.ts` keeps that file's imports in
 * the browser, the database client among them.
 */
import { isSessionExpired } from "~/features/auth/auth.agent";
import { endSession } from "~/features/auth/auth.session";

/**
 * Run a write against the user's PDS after Postgres has it. A PDS that is down must not
 * lose the change (it is sent at the next sign-in); a PDS that has signed the user out
 * signs them out here too.
 */
export async function alsoOnPds(did: string | undefined, write: (did: string) => Promise<void>) {
  if (!did) return;
  try {
    await write(did);
  } catch (err) {
    if (isSessionExpired(err)) {
      await endSession();
      throw new Error("SESSION_EXPIRED");
    }
    if (err instanceof Error && err.message === "SESSION_EXPIRED") throw err;
    console.error("[entries] PDS write failed; will retry at next sign-in:", err);
  }
}
