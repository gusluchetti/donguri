/**
 * Development only: create (or reuse) a demo account and print a session token for it, so
 * the signed-in pages can be tried without going through a real provider.
 *
 *   bun run dev:session [--prod_copy]     the same choice of database as `bun run dev`
 *   then, in the browser console on the dev site:  document.cookie = "donguri-session=<token>; path=/"
 */
import { getDb } from "~/db";
import { createSession, signInWithIdentity } from "~/features/auth/auth.store";
import { pickDatabase, prepare } from "./dev-db";

if (process.env.NODE_ENV === "production") {
  process.stderr.write("dev-session refuses to run in production.\n");
  process.exit(1);
}

process.env.DATABASE_URL = await prepare(pickDatabase(process.argv.slice(2)));
const db = getDb();
const account = await signInWithIdentity(db, {
  provider: "github",
  subject: "dev-demo",
  handle: "demo",
});
process.stdout.write(`${await createSession(db, account)}\n`);
process.exit(0);
