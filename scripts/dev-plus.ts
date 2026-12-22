/**
 * Development only: give an account donguri Plus, or take it away, as a payment or a refund
 * from Creem would. The page asks the session each time, so a reload shows it.
 *
 *   bun run dev:plus on|off [handle] [--prod_copy]     without a handle, whoever used the site last
 */
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { sessions, users } from "~/db/schema";
import { applyChange } from "~/features/plus/plus.data";
import { pickDatabase, prepare } from "./dev-db";

const stop = (message: string): never => {
  process.stderr.write(`${message}\n`);
  process.exit(1);
};
if (process.env.NODE_ENV === "production") stop("dev-plus refuses to run in production.");

const args = process.argv.slice(2);
const [state, handle, ...more] = args.filter((arg) => !arg.startsWith("--"));
if ((state !== "on" && state !== "off") || more.length) {
  stop("bun run dev:plus on|off [handle] [--prod_copy]");
}

process.env.DATABASE_URL = await prepare(pickDatabase(args.filter((arg) => arg.startsWith("--"))));
const db = getDb();
const [user] = await db
  .select({ id: users.id, handle: users.handle })
  .from(users)
  .leftJoin(sessions, eq(sessions.userId, users.id))
  .where(handle ? eq(users.handle, handle) : sql`${sessions.id} is not null`)
  .orderBy(desc(sql`coalesce(${sessions.lastSeenAt}, ${users.createdAt})`))
  .limit(1);
if (!user) stop(handle ? `No account "${handle}" here.` : "Nobody has signed in here yet.");

// Paid once: it never runs out, and Creem is not asked about it.
const id = `dev_${user.id}`;
const at = new Date();
await applyChange(
  db,
  state === "on"
    ? { type: "paid", at, id, userId: user.id, customerId: id, plan: "lifetime", until: null }
    : { type: "refunded", at, ids: [id], customerId: id, once: true },
);
console.log(`\n  Plus ${state} for ${user.handle}\n`);
process.exit(0);
