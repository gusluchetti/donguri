// Fails when the title page mixes up two titles' logs, when a tab opened before a deploy does
// not move to the new build at its next page, or when the pages a person keeps their catalog
// through (the catalog, search, the file to download, signing out, deleting the account) stop
// doing what they say. Run after `bun run build`, against a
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
import { entries, users } from "~/db/schema";
import {
  createSession,
  deleteUser,
  readSession,
  signInWithIdentity,
} from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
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

const movies = (await listWorkRows({ kind: "movie" }, { limit: 4 })).items;
const [series] = (await listWorkRows({ kind: "tv" }, { limit: 1 })).items;
if (movies.length < 4 || !series) {
  throw new Error("fewer than 4 movies and a series in the database: seed it first");
}
const [first, second, third] = movies.map((row) => row.wikidataId);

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

  // 4. A tab opened before a deploy. The script of a page it has not been to is gone from the
  // server (answered 404 here, once); the service worker is kept out so the request is seen.
  const old = await browser.newContext({ serviceWorkers: "block" });
  const tab = await old.newPage();
  let gone = 0;
  await tab.route("**/assets/search-*.js", (route) =>
    gone++ === 0 ? route.fulfill({ status: 404, body: "gone" }) : route.continue(),
  );
  await tab.goto(`${base}/privacy`, { waitUntil: "networkidle" });
  await tab.evaluate(() => Object.assign(window, { sameLoad: true }));
  const sameLoad = () => tab.evaluate(() => "sameLoad" in window);
  const search = tab.locator('a[href="/search"]').first();
  await search.hover();
  await until(async () => gone, (count) => count > 0, 3000);
  await Bun.sleep(500);
  check(gone > 0 && (await sameLoad()), "pointing at a link whose script is gone does not reload the page");
  await search.click();
  await tab.getByRole("heading", { name: "Search", level: 1 }).waitFor({ timeout: 8000 });
  check(!(await sameLoad()), "and going to that page loads it whole, from the new build");

  // The same when the tab only hears of a new build: looked at again after a while, it asks the
  // server which build is current.
  const idle = await old.newPage();
  await idle.clock.install();
  await idle.route("**/sw.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'const CACHE_NAME = "donguri-anotherbuild";' }),
  );
  await idle.goto(`${base}/privacy`, { waitUntil: "networkidle" });
  await idle.evaluate(() => Object.assign(window, { sameLoad: true }));
  await idle.clock.fastForward("06:00");
  const asked = idle.waitForRequest("**/sw.js");
  await idle.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await asked;
  await Bun.sleep(300);
  await idle.locator('a[href="/search"]').first().click();
  await idle.getByRole("heading", { name: "Search", level: 1 }).waitFor({ timeout: 8000 });
  check(
    !(await idle.evaluate(() => "sameLoad" in window)),
    "a tab that hears of a new build loads its next page whole",
  );

  // Someone new: the home page sends them to the welcome once, their pick lands in the catalog
  // as done, and the home page is theirs after that.
  const newcomer = await signInWithIdentity(db, {
    provider: "github",
    subject: `check-browser-new-${Date.now()}`,
    handle: "check-browser-new",
  });
  try {
    const fresh = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await fresh.addCookies([
      { name: "donguri-session", value: await createSession(db, newcomer), url: base },
    ]);
    const hello = await fresh.newPage();
    await hello.goto(base, { waitUntil: "networkidle" });
    check(new URL(hello.url()).pathname === "/welcome", "a first visit goes to the welcome");
    await hello.getByRole("link", { name: "Start" }).click();
    await hello.getByRole("checkbox", { name: "Movies" }).check();
    await hello.getByRole("link", { name: "Next" }).click();
    await hello.getByRole("heading", { name: "Have you finished any of these?" }).waitFor();
    const offered = hello.locator(".picks input[type=checkbox]").first();
    const pickedTitle = (await offered.getAttribute("aria-label")) as string;
    await offered.check();
    await hello.getByRole("button", { name: "Add 1 and finish" }).click();
    await hello.waitForURL((url) => url.pathname === "/");
    const [kept] = await db
      .select({ status: entries.status })
      .from(entries)
      .where(eq(entries.userId, newcomer.userId));
    check(kept?.status === "done", "the title picked there is in the catalog as done");
    await hello.getByRole("link", { name: pickedTitle }).first().waitFor({ timeout: 8000 });
    await hello.goto(base, { waitUntil: "networkidle" });
    check(new URL(hello.url()).pathname === "/", "and the welcome is not shown a second time");
  } finally {
    await deleteUser(db, newcomer.userId);
  }

  // Nobody signed in: the pages that are someone's send to the sign-in, a cookie that is not a
  // session is no session, and a provider's answer to a sign-in this browser did not start
  // signs nobody in.
  const nobody = await browser.newContext();
  const out = await nobody.newPage();
  const landsOn = async (p: Page, path: string) => {
    await p.goto(`${base}${path}`, { waitUntil: "networkidle" });
    return new URL(p.url()).pathname;
  };
  check((await landsOn(out, "/settings")) === "/login", "signed out, the settings go to the sign-in");
  check((await landsOn(out, "/profile")) === "/login", "and so does the profile");
  await nobody.addCookies([{ name: "donguri-session", value: "not-a-session", url: base }]);
  check((await landsOn(out, "/settings")) === "/login", "a made-up session cookie is no session");
  await nobody.clearCookies();
  await out.goto(`${base}/auth/github/callback?code=made-up&state=made-up`, {
    waitUntil: "networkidle",
  });
  await out.getByRole("heading", { name: "Sign-in failed" }).waitFor({ timeout: 8000 });
  const cookies = await nobody.cookies(base);
  check(
    !cookies.some((cookie) => cookie.name === "donguri-session"),
    "a sign-in answer this browser did not ask for signs nobody in",
  );

  // Someone with a catalog. `account` above has titles of its own by now: none of them may show
  // up here.
  const [mine, planned, , added] = movies;
  const theirs = movies[2];
  const keeper = await signInWithIdentity(db, {
    provider: "github",
    subject: `check-browser-keeper-${Date.now()}`,
    handle: "check-browser-keeper",
  });
  try {
    await db.update(users).set({ welcomedAt: new Date() }).where(eq(users.id, keeper.userId));
    await saveEntry(db, keeper.userId, { wikidataId: mine.wikidataId, status: "done", rating: 80 });
    await saveEntry(db, keeper.userId, { wikidataId: planned.wikidataId, status: "planned" });
    await saveEntry(db, keeper.userId, { wikidataId: series.wikidataId, status: "started" });
    const kept = (wikidataId: string) =>
      db
        .select()
        .from(entries)
        .where(and(eq(entries.userId, keeper.userId), eq(entries.wikidataId, wikidataId)))
        .then(([row]) => row ?? null);
    const session = await createSession(db, keeper);
    const home = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await home.addCookies([{ name: "donguri-session", value: session, url: base }]);
    const own = await home.newPage();
    const errors: string[] = [];
    own.on("pageerror", (error) => errors.push(String(error)));
    const main = own.getByRole("main");
    const row = (wikidataId: string) => main.locator(`a[href="/title/${wikidataId}"]`);

    // The catalog: its own titles, by status.
    await own.goto(base, { waitUntil: "networkidle" });
    await main.getByRole("tab", { name: "All 3" }).waitFor({ timeout: 8000 });
    check(
      (await row(mine.wikidataId).count()) > 0 && (await row(series.wikidataId).count()) > 0,
      "the catalog lists the person's titles",
    );
    check((await row(theirs.wikidataId).count()) === 0, "and none of someone else's");
    await main.getByRole("tab", { name: "Done 1" }).click();
    await own.waitForURL((url) => url.searchParams.get("status") === "done");
    await row(planned.wikidataId).first().waitFor({ state: "detached", timeout: 8000 });
    check(
      (await row(mine.wikidataId).count()) > 0 && (await row(series.wikidataId).count()) === 0,
      "a status tab keeps only the titles with that status",
    );

    // Search: the box in the header finds a title by name, a kind narrows it, Add adds it.
    await own.getByRole("combobox", { name: "Search titles" }).fill(series.title);
    await own.getByRole("button", { name: "Search", exact: true }).click();
    await own.waitForURL((url) => url.pathname === "/search" && url.searchParams.has("q"));
    await row(series.wikidataId).first().waitFor({ timeout: 8000 });
    check(
      (await main.locator('a[href^="/title/"]').first().getAttribute("href")) ===
        `/title/${series.wikidataId}`,
      `searching for "${series.title}" puts it first`,
    );
    await main.getByRole("tab", { name: "Movies" }).click();
    await row(series.wikidataId).first().waitFor({ state: "detached", timeout: 8000 });
    check((await row(series.wikidataId).count()) === 0, "the Movies tab leaves a series out");
    await own.getByRole("searchbox", { name: "Search titles" }).fill(added.title);
    await own.getByRole("button", { name: "Search", exact: true }).click();
    const hit = main
      .locator(".hit")
      .filter({ has: own.locator(`a[href="/title/${added.wikidataId}"]`) })
      .first();
    await hit.getByRole("button", { name: "Add" }).click();
    const fromSearch = await until(() => kept(added.wikidataId), Boolean);
    check(fromSearch !== null, "Add on a search result puts the title in the catalog");

    // The title page: the next episode of a started series, and taking a title out.
    await own.goto(`${base}/title/${series.wikidataId}`, { waitUntil: "networkidle" });
    await own.getByRole("button", { name: "Log next episode" }).click();
    const logged = await until(
      () => kept(series.wikidataId),
      (entry) => JSON.stringify(entry?.watchedEpisodes ?? {}).length > 2,
    );
    check(
      JSON.stringify(logged?.watchedEpisodes ?? {}).length > 2 && logged?.status === "started",
      "Log next episode marks one episode of the series watched",
    );
    await own.goto(`${base}/title/${added.wikidataId}`, { waitUntil: "networkidle" });
    await own.getByRole("button", { name: "Remove", exact: true }).click();
    const removed = await until(() => kept(added.wikidataId), (entry) => entry === null);
    check(removed === null, "Remove takes the title out of the catalog");
    check((await kept(mine.wikidataId)) !== null, "and leaves the others in");

    // Settings: the catalog as a file, in both forms.
    await own.goto(`${base}/settings`, { waitUntil: "networkidle" });
    const fileFrom = async (button: string) => {
      const [download] = await Promise.all([
        own.waitForEvent("download"),
        own.getByRole("button", { name: button }).click(),
      ]);
      return Bun.file(await download.path()).text();
    };
    const ours = [mine.wikidataId, planned.wikidataId, series.wikidataId];
    const json = await fileFrom("Download JSON");
    const records: unknown[] = JSON.parse(json).records;
    check(
      records.length === 3 && ours.every((id) => json.includes(id)),
      `the JSON file holds the three titles (it holds ${records.length})`,
    );
    const csv = (await fileFrom("Download CSV")).trim().split("\r\n");
    check(
      csv.length === 4 && ours.every((id) => csv.some((line) => line.startsWith(`${id},`))),
      `the CSV file holds a heading and the three titles (it has ${csv.length} lines)`,
    );

    // Signing out ends the session itself, so a copy of the cookie is worth nothing.
    await own.goto(`${base}/profile`, { waitUntil: "networkidle" });
    await own.getByRole("button", { name: "Sign out" }).click();
    const ended = await until(() => readSession(db, session), (found) => found === null);
    check(ended === null, "signing out ends the session on the server");
    const copy = await browser.newContext();
    await copy.addCookies([{ name: "donguri-session", value: session, url: base }]);
    check(
      (await landsOn(await copy.newPage(), "/settings")) === "/login",
      "and a copy of its cookie no longer opens the settings",
    );

    // Deleting the account: only once the words are typed, and then all of it.
    const again = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await again.addCookies([
      { name: "donguri-session", value: await createSession(db, keeper), url: base },
    ]);
    const last = await again.newPage();
    last.on("pageerror", (error) => errors.push(String(error)));
    await last.goto(`${base}/settings`, { waitUntil: "networkidle" });
    await last.getByRole("button", { name: "Delete account" }).click();
    const dialog = last.getByRole("dialog");
    const confirm = dialog.getByRole("button", { name: "Delete account" });
    await dialog.getByRole("textbox").fill("delete my");
    check(await confirm.isDisabled(), "the account cannot be deleted before the words are typed");
    await dialog.getByRole("textbox").fill("delete my account");
    await confirm.click();
    await last.waitForURL((url) => url.pathname === "/");
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, keeper.userId));
    const left = await db.select({ id: entries.id }).from(entries).where(eq(entries.userId, keeper.userId));
    check(!user && left.length === 0, "deleting the account removes it and its catalog");
    check((await saved(third)) !== null, "and nobody else's");
    check(errors.length === 0, `no errors on those pages${errors.map((e) => `\n        ${e}`).join("")}`);
  } finally {
    await deleteUser(db, keeper.userId);
  }
} finally {
  await browser.close();
  await deleteUser(db, account.userId);
  server.kill();
}

if (failed > 0) {
  console.error(`${failed} browser check(s) failed`);
  process.exit(1);
}
console.log("  the title page, an old tab, the welcome, the catalog and the account all hold");
process.exit(0);
