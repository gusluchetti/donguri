/**
 * Apply pending migrations from ./drizzle to DATABASE_URL. Used in development and, bundled
 * into dist/migrate.js, by the production image, so both run the same code. Writing new
 * migrations is still `bun run db:generate` (drizzle-kit, a dev tool).
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const isLocal = /localhost|127\.0\.0\.1/.test(url) || process.env.DATABASE_SSL === "disable";
const client = postgres(url, { max: 1, ssl: isLocal ? undefined : "require", onnotice: () => {} });
try {
  await migrate(drizzle(client), { migrationsFolder: process.env.MIGRATIONS_DIR || "./drizzle" });
  console.log("migrations applied");
} finally {
  await client.end();
}
