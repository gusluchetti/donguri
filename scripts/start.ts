/**
 * Production server (Bun only): static files from dist/client, everything else to the built
 * TanStack Start handler. `bun run build` must have run first.
 */
import { stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

const distDir = resolve(import.meta.dir, "../dist");
const clientDir = join(distDir, "client");
const handler: { fetch: (request: Request) => Promise<Response> } = (
  await import(join(distDir, "server/server.js"))
).default;

async function staticFile(pathname: string): Promise<Response | null> {
  const path = join(clientDir, pathname);
  // Nothing outside dist/client, whatever the path says.
  if (!path.startsWith(clientDir + sep)) return null;
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return null;

  const file = Bun.file(path);
  const headers: Record<string, string> = {
    "Content-Type": pathname === "/manifest.json" ? "application/manifest+json" : file.type,
  };
  // Build output under /assets has its content hash in the name, so it never changes.
  if (pathname.startsWith("/assets/")) {
    headers["Cache-Control"] = "public, max-age=31536000, immutable";
  }
  // The service worker must be re-checked on every visit or old clients never update.
  if (pathname === "/sw.js") headers["Cache-Control"] = "no-cache";
  // Icons and splash screens keep their names when they change, so a day, not a year.
  else if (file.type.startsWith("image/")) headers["Cache-Control"] = "public, max-age=86400";
  return new Response(file, { headers });
}

const server = Bun.serve({
  port: Number.parseInt(process.env.PORT || "3000", 10),
  hostname: "0.0.0.0",
  async fetch(request) {
    const { pathname } = new URL(request.url);
    return (await staticFile(pathname)) ?? handler.fetch(request);
  },
});
console.log(`listening on ${server.hostname}:${server.port}`);

// Let requests in flight finish when the container is stopped: a deploy stops the old container
// while the new one is already answering. One that outlasts the wait is cut off.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    setTimeout(() => process.exit(0), 25_000).unref();
    server.stop().then(() => process.exit(0));
  });
}
