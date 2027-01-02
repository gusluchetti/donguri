// Fails when a page stops being fast to serve or cheap to load. Run after `bun run build`,
// against a seeded database.
//
//   bun run check:pages
//
// Three kinds of check, most reliable first:
//   - the page is really rendered on the server (its title is in the HTML);
//   - the server and browser bundles carry the same build id, so the browser keeps what the
//     server rendered instead of fetching it all again;
//   - HTML size and render time stay under budget. Time depends on the machine, so its budget
//     is loose: it catches a page that became several times slower, not a few milliseconds.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "~/db";
import { collectionMembers, oauthStates, works } from "~/db/schema";
import { listWorkRows } from "~/features/works/works.data";

const RENDER_BUDGET_MS = Number.parseInt(process.env.PAGE_BUDGET_MS || "100", 10);
const HTML_BUDGET_KB = 20;
const RUNS = 7;

const handler: { fetch: (request: Request) => Promise<Response> } = (
  await import(join(import.meta.dir, "../dist/server/server.js"))
).default;

const db = getDb();
// The first of each type as the lists order them, so it is on the first page of its list.
const best = async (type: "movie" | "tv" | "game") => {
  const [row] = (await listWorkRows({ type }, { limit: 1 })).items;
  if (!row) throw new Error(`no ${type} in the database: seed it first (bun run db:seed)`);
  return { id: row.wikidataId, title: row.title };
};
const [movie, series, game] = await Promise.all([best("movie"), best("tv"), best("game")]);
const [member] = await db
  .select({ id: collectionMembers.collectionWikidataId })
  .from(collectionMembers)
  .innerJoin(works, eq(works.wikidataId, collectionMembers.workWikidataId))
  .limit(1);

const pages: { path: string; mustContain: string }[] = [
  { path: "/", mustContain: "donguri" },
  { path: "/search", mustContain: movie.title },
  { path: "/search?type=game", mustContain: game.title },
  { path: `/title/${movie.id}`, mustContain: movie.title },
  { path: `/title/${series.id}`, mustContain: series.title },
  { path: `/title/${game.id}`, mustContain: game.title },
];
if (member) pages.push({ path: `/collection/${member.id}`, mustContain: "titles" });

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("'", "&#x27;");

let failed = 0;
const fail = (message: string) => {
  failed++;
  console.error(`  FAIL  ${message}`);
};

let serverBuildId: string | null = null;
for (const page of pages) {
  const get = async () => {
    const started = performance.now();
    const response = await handler.fetch(new Request(`http://localhost${page.path}`));
    const body = await response.text();
    return { status: response.status, body, ms: performance.now() - started };
  };
  await get();
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await get());
  const last = runs[runs.length - 1];
  const median = runs.map((run) => run.ms).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
  const kb = Bun.gzipSync(Buffer.from(last.body)).length / 1024;
  console.log(
    `  ${page.path.padEnd(24)} ${String(last.status)}  ${median.toFixed(1).padStart(6)} ms  ${kb.toFixed(1).padStart(5)} kB`,
  );

  if (last.status !== 200) fail(`${page.path} answered ${last.status}`);
  if (!last.body.includes(page.mustContain) && !last.body.includes(escaped(page.mustContain))) {
    fail(`${page.path} was not rendered on the server: "${page.mustContain}" is not in the HTML`);
  }
  if (median > RENDER_BUDGET_MS) {
    fail(`${page.path} took ${median.toFixed(0)} ms, budget ${RENDER_BUDGET_MS} ms`);
  }
  if (kb > HTML_BUDGET_KB) fail(`${page.path} is ${kb.toFixed(0)} kB, budget ${HTML_BUDGET_KB} kB`);
  serverBuildId ??= /"(?:work|works)",(?:"browse",)?"([a-z0-9]{6,12})"/.exec(last.body)?.[1] ?? null;
}

// A title or collection that is not in the catalog is not found, not a server error: crawlers
// ask for ids that were merged away or never held a work, and each 500 is an alarm.
for (const path of ["/title/Q999999999999", "/collection/Q999999999999"]) {
  const response = await handler.fetch(new Request(`http://localhost${path}`));
  console.log(`  ${path.padEnd(24)} ${response.status}`);
  if (response.status !== 404) fail(`${path} answered ${response.status}, not 404`);
}

// A Bluesky sign-in is finished only by the browser that started it: a link to the end of someone
// else's is turned away before anything is asked of their server, and leaves it as it was.
const state = `check-${crypto.randomUUID()}`;
await db.insert(oauthStates).values({
  key: state,
  value: JSON.stringify({ appState: "the browser that started" }),
  expiresAt: new Date(Date.now() + 60_000),
});
for (const cookie of ["", "donguri-atproto=another"]) {
  const response = await handler.fetch(
    new Request(`http://localhost/auth/callback?code=abc&state=${state}`, {
      headers: { accept: "text/html", cookie },
    }),
  );
  if (response.status !== 400) fail(`another browser's sign-in answered ${response.status}`);
}
const kept = await db.delete(oauthStates).where(eq(oauthStates.key, state)).returning();
if (kept.length !== 1) fail("another browser's sign-in was used up");

// The id is part of every query key. If the browser bundle does not hold the server's, every
// query the server rendered is fetched a second time right after the page loads.
if (!serverBuildId) {
  fail("no build id found in the rendered pages");
} else {
  const assets = join(import.meta.dir, "../dist/client/assets");
  const scripts = (await readdir(assets)).filter((file) => file.endsWith(".js"));
  const texts = await Promise.all(scripts.map((file) => Bun.file(join(assets, file)).text()));
  if (texts.some((text) => text.includes(serverBuildId as string))) {
    console.log(`  build id ${serverBuildId} is shared by the server and browser bundles`);
  } else {
    fail(`build id ${serverBuildId} is in the server's pages but in no browser script`);
  }
}

if (failed > 0) {
  console.error(`${failed} page check(s) failed`);
  process.exit(1);
}
console.log(`  all pages rendered on the server, under ${RENDER_BUDGET_MS} ms and ${HTML_BUDGET_KB} kB`);
process.exit(0);
