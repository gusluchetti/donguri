/**
 * The dev site, on a database that is ready for it.
 *
 *   bun run dev                    on dev_copy, the seed catalog
 *   bun run dev --prod_copy        on prod_copy, production's data
 *   bun run dev:all [--prod_copy]  the same, with the tunnel to dev.donguri.app
 */
import { pickDatabase, prepare } from "./dev-db";

const args = process.argv.slice(2);
const name = pickDatabase(args.filter((arg) => arg !== "--tunnel"));
const DATABASE_URL = await prepare(name);
console.log(`\n  database: ${name}\n`);

const vite = "bun --bun vite dev --port 3000 --host";
const command = args.includes("--tunnel")
  ? ["concurrently", "-k", "-n", "tunnel,vite", "-c", "magenta,green", "cloudflared tunnel run donguri-dev", vite]
  : vite.split(" ");
// The database picked here wins over the one .env names.
const site = Bun.spawn(command, {
  env: { ...process.env, DATABASE_URL },
  stdio: ["inherit", "inherit", "inherit"],
});
// Ctrl+C reaches the site too: wait for it to close, so nothing is left on the port.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => site.kill(signal));
process.exit(await site.exited);
