// Fails when the title page mixes up two titles' logs. Run after `bun run build`, against a
// seeded database, with Playwright's Chromium installed (`bunx playwright install chromium`).
//
//   bun run check:browser
//
// It starts the built server, signs a throwaway account in, and works the page in a real
// browser. Going from one title straight to another (Shuffle, back) once kept the first title's
// log on screen and saved it to the second: these are the three ways that showed, each checked
// against what was saved, not only what is on screen.
import { and, eq } from "drizzle-orm";
import { chromium, type Page } from "playwright";
import { getDb } from "~/db";
import { entries } from "~/db/schema";
import { createSession, deleteUser, signInWithIdentity } from "~/features/auth/auth.store";
import { listWorkRows } from "~/features/works/works.data";

const PORT = process.env.CHECK_PORT || "3112";
const base = `http://localhost:${PORT}`;
const db = getDb();

let failed = 0;
const check = (ok: boolean, message: string) => {
  if (!ok) failed++;
  console[ok ? "log" : "error"](`  ${ok ? "ok  " : "FAIL"}  ${message}`);
};

/** Ask again until it holds, for what the page does a moment later (a save, a page change). */
async function until<T>(read: () => Promise<T>, holds: (value: T) => boolean, ms = 8000) {
  const end = Date.now() + ms;
  let value = await read();
  while (!holds(value) && Date.now() < end) {
    await Bun.sleep(100);
    value = await read();
  }
  return value;
}

const server = Bun.spawn([process.execPath, "scripts/start.ts"], {
  env: { ...process.env, PORT },
  stdout: "ignore",
  stderr: "inherit",
});
const up = await until(
  () => fetch(`${base}/privacy`).then(
    (response) => response.ok,
    () => false,
  ),
  (ok) => ok,
  20000,
);
if (!up) {
  server.kill();
  throw new Error(`the built server did not start on port ${PORT}: run bun run build first`);
}

const account = await signInWithIdentity(db, {
  provider: "github",
  subject: `check-browser-${Date.now()}`,
  handle: "check-browser",
});
const token = await createSession(db, account);
const saved = async (wikidataId: string) => {
  const [row] = await db
    .select({ status: entries.status, isFavorite: entries.isFavorite })
    .from(entries)
    .where(and(eq(entries.userId, account.userId), eq(entries.wikidataId, wikidataId)));
  return row ?? null;
};

const movies = (await listWorkRows({ kind: "movie" }, { limit: 3 })).items.map(
  (row) => row.wikidataId,
);
if (movies.length < 3) throw new Error("fewer than 3 movies in the database: seed it first");
const [first, second, third] = movies;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: "donguri-session", value: token, url: base }]);
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));

  const log = page.locator('section[aria-label="Your log"]');
  const shown = async () => {
    const chosen = log.locator('[role="radio"][aria-checked="true"]');
    return (await chosen.count()) ? (await chosen.first().innerText()).trim() : null;
  };
  const titleOf = (p: Page) => new URL(p.url()).pathname.split("/").pop() as string;
  const open = async (wikidataId: string) => {
    await page.goto(`${base}/title/${wikidataId}`, { waitUntil: "networkidle" });
    await log.waitFor();
  };
  const choose = (name: string) => log.getByRole("radio", { name, exact: true }).click();
  /** Shuffle to a title this account has no entry for, and wait until that title is on screen. */
  const shuffle = async () => {
    const from = titleOf(page);
    await page.getByRole("button", { name: "Shuffle" }).click();
    await page.waitForURL((url) => url.pathname.startsWith("/title/") && !url.pathname.endsWith(from));
    const to = titleOf(page);
    await page.locator(`[data-title-poster="${to}"]`).waitFor();
    await log.waitFor();
    return to;
  };

  // 1. A saved status does not show on the next title.
  await open(first);
  await choose("Planned");
  await until(
    () => saved(first),
    (row) => row?.status === "planned",
  );
  let next = await shuffle();
  if (!(await saved(next))) {
    check((await shown()) === null, "after Shuffle, the next title shows no status");
  }

  // 2. A status set just before Shuffle, inside the save pause, is saved to its own title.
  await open(second);
  await choose("Started");
  next = await shuffle();
  const hadEntry = next === first;
  const own = await until(
    () => saved(second),
    (row) => row?.status === "started",
  );
  check(own?.status === "started", "a status set just before Shuffle is saved to its own title");
  if (!hadEntry) {
    await Bun.sleep(1000);
    check((await saved(next)) === null, "and nothing is saved to the title Shuffle opened");
  }

  // 3. Going back to a done title after starting another keeps it done.
  await open(third);
  await choose("Done");
  await until(
    () => saved(third),
    (row) => row?.status === "done",
  );
  next = await shuffle();
  await choose("Started");
  await until(
    () => saved(next),
    (row) => row?.status === "started",
  );
  await page.goBack();
  await page.locator(`[data-title-poster="${third}"]`).waitFor();
  const back = await until(shown, (status) => status === "Done", 3000);
  check(back === "Done", `back on the done title, it shows Done (it shows ${back ?? "no status"})`);
  const favorite = page.getByRole("button", { name: "Favorite", exact: true });
  if (await favorite.count()) await favorite.first().click();
  const kept = await until(
    () => saved(third),
    (row) => row?.isFavorite === true,
  );
  check(
    kept?.isFavorite === true && kept.status === "done",
    `marking it a favorite keeps it done (saved: ${kept?.status}, favorite ${kept?.isFavorite})`,
  );

  check(pageErrors.length === 0, `no errors on the page${pageErrors.map((e) => `\n        ${e}`).join("")}`);
} finally {
  await browser.close();
  await deleteUser(db, account.userId);
  server.kill();
}

if (failed > 0) {
  console.error(`${failed} browser check(s) failed`);
  process.exit(1);
}
console.log("  each title keeps its own log");
process.exit(0);
