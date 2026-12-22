/**
 * The two local databases, and getting one ready:
 *
 *   dev_copy    the seed catalog: small, made here, fine to break. The default.
 *   prod_copy   production's data, loaded by `bun run db:prod-copy`. Picked with --prod_copy.
 *
 *   bun run db:reset     throw dev_copy away and make it again; prod_copy is left alone
 */
import { $ } from "bun";
import postgres from "postgres";

const SERVER = "postgresql://postgres:password@localhost:5433";
export type DevDatabase = "dev_copy" | "prod_copy";
const urlOf = (name: string) => `${SERVER}/${name}`;
const connect = (name: string) =>
  postgres(urlOf(name), { max: 1, connect_timeout: 3, onnotice: () => {} });

/** The database the command line asks for. Any other flag is a mistake, not dev_copy. */
export function pickDatabase(args: readonly string[]): DevDatabase {
  const other = args.filter((arg) => !/^--prod[_-]copy$/.test(arg));
  if (other.length) {
    console.error(`unknown: ${other.join(" ")}. The only choice is --prod_copy.`);
    process.exit(1);
  }
  return args.length ? "prod_copy" : "dev_copy";
}

async function answers(): Promise<boolean> {
  const sql = connect("postgres");
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end();
  }
}

/** Start Postgres if it is not up, and bring the database to this branch. Returns its address. */
export async function prepare(name: DevDatabase, fresh = false): Promise<string> {
  if (!(await answers())) await $`docker compose up --detach --wait db`;
  const server = connect("postgres");
  if (fresh) await server`drop database if exists ${server(name)} with (force)`;
  const [there] = await server`select 1 from pg_database where datname = ${name}`;
  if (!there && name === "prod_copy") {
    console.error("There is no prod_copy yet. Load one: bun run db:prod-copy <backup.dump>");
    process.exit(1);
  }
  if (!there) await server`create database ${server(name)}`;
  await server.end();

  const env = { ...process.env, DATABASE_URL: urlOf(name) };
  const sql = connect(name);
  await sql.file("deploy/initdb/01-extensions.sql");
  await $`bun scripts/migrate.ts`.env(env);
  const [seeded] = await sql`select 1 from works limit 1`;
  await sql.end();
  if (!seeded && name === "dev_copy") await $`bun run db:seed`.env(env);
  return urlOf(name);
}

if (import.meta.main) await prepare("dev_copy", process.argv.includes("--fresh"));
