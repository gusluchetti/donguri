// Fails when the title page mixes up two titles' logs, when a title is drawn in pieces (its
// poster and name first, its log and facts later), when a tab opened before a deploy does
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
//
// The checks stand in sections (see `sections` at the end) that run side by side, each with
// people and browser windows of its own. A section must not lean on what another one does: what
// it needs in a catalog, it puts there. Its lines are printed together, when it ends.
import { and, desc, eq, inArray, ne, notInArray } from "drizzle-orm";
import { type Browser, chromium, type Page } from "playwright";
import { getDb } from "~/db";
import { entries, users, workExternalIds, works } from "~/db/schema";
import {
  createSession,
  deleteUser,
  readSession,
  signInWithIdentity,
} from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
import { applyChange } from "~/features/plus/plus.data";
import { listWorkRows } from "~/features/works/works.data";

const PORT = process.env.CHECK_PORT || "3112";
const base = `http://localhost:${PORT}`;
const db = getDb();

type Check = (ok: boolean, message: string) => void;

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

const landsOn = async (p: Page, path: string) => {
  await p.goto(`${base}${path}`, { waitUntil: "networkidle" });
  return new URL(p.url()).pathname;
};

/** What is saved of a title in this person's catalog. */
const savedBy = async (userId: string, wikidataId: string) => {
  const [row] = await db
    .select({
      status: entries.status,
      isFavorite: entries.isFavorite,
      marks: entries.marks,
      volumes: entries.episodeProgress,
      times: entries.times,
    })
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.wikidataId, wikidataId)));
  return row ?? null;
};

const movies = (await listWorkRows({ type: "movie" }, { limit: 4 })).items;
const [series] = (await listWorkRows({ type: "tv" }, { limit: 1 })).items;
if (movies.length < 4 || !series) {
  throw new Error("fewer than 4 movies and a series in the database: seed it first");
}
const [first, second, third] = movies.map((row) => row.wikidataId);

const [mine, later, , added] = movies;

/** Every account made here, deleted at the end whatever happens. */
const people: string[] = [];
async function newPerson(name: string) {
  const person = await signInWithIdentity(db, {
    provider: "github",
    subject: `check-browser-${name}-${Date.now()}`,
    handle: `check-browser-${name}`,
  });
  people.push(person.userId);
  return person;
}

/** Someone signed in, in a window of their own. `errors` fills with what goes wrong on the page. */
async function newWindow(
  browser: Browser,
  person: Awaited<ReturnType<typeof newPerson>>,
  options: Parameters<Browser["newContext"]>[0] = {},
) {
  const session = await createSession(db, person);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  await context.addCookies([{ name: "donguri-session", value: session, url: base }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  return { session, context, page, errors };
}
const listed = (errors: string[]) => errors.map((error) => `\n        ${error}`).join("");

const plusFor = (userId: string) =>
  applyChange(db, {
    type: "paid",
    at: new Date(),
    id: `check_${userId}`,
    userId,
    customerId: "check",
    plan: "lifetime",
    until: null,
  });

/** Someone with a catalog: a movie that is done, one that is next, and a current series. */
async function newKeeper(browser: Browser, name: string) {
  const keeper = await newPerson(name);
  await db.update(users).set({ welcomedAt: new Date() }).where(eq(users.id, keeper.userId));
  await saveEntry(db, keeper.userId, { wikidataId: mine.wikidataId, status: "done", rating: 80 });
  await saveEntry(db, keeper.userId, { wikidataId: later.wikidataId, status: "next" });
  await saveEntry(db, keeper.userId, { wikidataId: series.wikidataId, status: "current" });
  const kept = (wikidataId: string) =>
    db
      .select()
      .from(entries)
      .where(and(eq(entries.userId, keeper.userId), eq(entries.wikidataId, wikidataId)))
      .then(([row]) => row ?? null);
  const { session, context: home, page: own, errors } = await newWindow(browser, keeper);
  const main = own.getByRole("main");
  const row = (wikidataId: string) => main.locator(`a[href="/title/${wikidataId}"]`);
  return { keeper, kept, session, home, own, errors, main, row };
}

/** The log on a title's page: each title keeps its own. */
async function titleLogs(browser: Browser, check: Check) {
  const account = await newPerson("log");
  const { page, errors } = await newWindow(browser, account);
  const saved = (wikidataId: string) => savedBy(account.userId, wikidataId);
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
  await choose("Next");
  await until(
    () => saved(first),
    (row) => row?.status === "next",
  );
  let next = await shuffle();
  if (!(await saved(next))) {
    check((await shown()) === null, "after Shuffle, the next title shows no status");
  }

  // 2. A status set just before Shuffle, inside the save pause, is saved to its own title.
  await open(second);
  await choose("Current");
  next = await shuffle();
  const hadEntry = next === first;
  const own = await until(
    () => saved(second),
    (row) => row?.status === "current",
  );
  check(own?.status === "current", "a status set just before Shuffle is saved to its own title");
  if (!hadEntry) {
    await Bun.sleep(1000);
    check((await saved(next)) === null, "and nothing is saved to the title Shuffle opened");
  }

  // 3. Going back to a title that is done after starting another keeps it done.
  await open(third);
  await choose("Done");
  await until(
    () => saved(third),
    (row) => row?.status === "done",
  );
  next = await shuffle();
  await choose("Current");
  await until(
    () => saved(next),
    (row) => row?.status === "current",
  );
  await page.goBack();
  await page.locator(`[data-title-poster="${third}"]`).waitFor();
  const back = await until(shown, (status) => status === "Done", 3000);
  check(back === "Done", `back on a title that is done, it shows Done (it shows ${back ?? "no status"})`);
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

  // 4. Leaving a title before its save is answered, then going back to it, shows what was saved.
  // The page is drawn from the copy it had before, and the entry that arrives after it was once
  // ignored: the log stayed empty, and a status picked in it wrote over the one saved.
  const HELD_MS = 400;
  await page.route("**/_serverFn/**", async (route) => {
    try {
      const response = await route.fetch();
      await Bun.sleep(HELD_MS);
      await route.fulfill({ response });
    } catch {
      // The page left before the answer.
    }
  });
  const fourth = movies[3].wikidataId;
  await open(fourth);
  await choose("Done");
  await until(
    () => saved(fourth),
    (row) => row?.status === "done",
  );
  await shuffle();
  await page.goBack();
  await page.locator(`[data-title-poster="${fourth}"]`).waitFor();
  const late = await until(shown, (status) => status === "Done", 6000);
  check(late === "Done", `left before its save was answered, a title still shows it (${late ?? "no status"})`);
  await page.unroute("**/_serverFn/**");

  // Done says nothing of the end, but for a title taken in at one go. Finished does: a comic's
  // volumes follow it, and a series asks for its episodes.
  const markedFinished = () =>
    log.getByRole("button", { name: "Finished", exact: true }).getAttribute("aria-pressed");
  check((await markedFinished()) === "true", "a movie that is done is finished");
  const manga = (await listWorkRows({ type: "manga" }, { limit: 40 })).items.find(
    (work) => (work.volumeCount ?? 0) > 1,
  );
  if (!manga) throw new Error("no manga with volumes in the database: seed it first");
  await open(manga.wikidataId);
  await log.getByRole("button", { name: "Log next volume" }).click();
  await choose("Done");
  const partway = await until(
    () => saved(manga.wikidataId),
    (row) => row?.status === "done",
  );
  check(
    partway?.volumes === 1 && partway.marks.length === 0 && (await markedFinished()) === "false",
    `a manga done after a volume keeps its count, unfinished (${partway?.volumes}, ${partway?.marks})`,
  );
  await log.getByRole("button", { name: "Finished", exact: true }).click();
  const whole = await until(
    () => saved(manga.wikidataId),
    (row) => row?.marks.includes("finished") ?? false,
  );
  check(whole?.volumes === manga.volumeCount, `finished, it has all its volumes (${whole?.volumes})`);
  await open(series.wikidataId);
  await choose("Done");
  const ask = page.getByText("Log all episodes?");
  await until(
    () => saved(series.wikidataId),
    (row) => row?.status === "done",
  );
  check((await ask.count()) === 0, "a series that is done is not asked about its episodes");
  await log.getByRole("button", { name: "Finished", exact: true }).click();
  await ask.waitFor();
  await page.getByRole("button", { name: "Yes, log all" }).click();
  const all = await until(
    () => saved(series.wikidataId),
    (row) => Object.keys(row?.times.at(-1)?.episodes ?? {}).length > 0,
  );
  check(
    all?.status === "done" && all.marks.includes("finished") && !!all.times.at(-1)?.episodes,
    "finished, it is, and its episodes are logged",
  );
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** One title to the next on a slow connection, frame by frame. */
async function inOneGoWhenSlow(browser: Browser, check: Check) {
  // Going from one title to another, the page changes in one go. The preview beside the
  // search results once drew the picked row's poster and title at once and its log and facts a
  // moment later, and the title page drew a spinner where the log was to be, which then pushed
  // the rest down. Every answer from the server is held back here, as on a slow connection, and
  // every frame the browser draws is looked at: none shows a title without its log and facts,
  // and nothing under them moves once they are drawn.
  const SLOW_MS = 500;
  // The service worker is kept out, so every request passes here and can be held back.
  const account = await newPerson("slow");
  await saveEntry(db, account.userId, { wikidataId: first, status: "next" });
  await saveEntry(db, account.userId, { wikidataId: second, status: "current" });
  await saveEntry(db, account.userId, { wikidataId: third, status: "done" });
  const { page: slow, errors } = await newWindow(browser, account, { serviceWorkers: "block" });
  // This account's entry for a title is held back twice as long as the title itself, so a
  // page that draws the title without waiting for the entry shows. Both are asked for by the
  // title's id; only the title's own answer carries its name.
  await slow.route("**/_serverFn/**", async (route) => {
    try {
      const response = await route.fetch();
      const body = await response.text();
      const forEntry =
        decodeURIComponent(route.request().url()).includes("wikidataId") &&
        !body.includes('"title"');
      await Bun.sleep(forEntry ? SLOW_MS * 2 : SLOW_MS);
      await route.fulfill({ response, body });
    } catch {
      // The page moved on before the answer came.
    }
  });
  type Frame = { title: string; whole: boolean; status: string | null; y: number | null; at: number };
  /** Start noting what each frame shows of one title: `box` holds it, `below` follows its log. */
  const watch = (box: string, heading: string, below: string, wholeWith: string[]) =>
    slow.evaluate(
      ({ box, heading, below, wholeWith }) => {
        const frames: Frame[] = [];
        Object.assign(window, { frames });
        const read = () => {
          const el = document.querySelector(box);
          const under = el?.querySelector(below);
          const chosen = el?.querySelector('section[aria-label="Your log"] [aria-checked="true"]');
          frames.push({
            title: el?.querySelector(heading)?.textContent ?? "",
            whole: !!el && wholeWith.every((part) => el.querySelector(part)),
            status: chosen?.textContent?.trim() ?? null,
            y: el && under ? under.getBoundingClientRect().top - el.getBoundingClientRect().top : null,
            at: performance.now(),
          });
          requestAnimationFrame(read);
        };
        read();
      },
      { box, heading, below, wholeWith },
    );
  const now = () => slow.evaluate(() => performance.now());
  /** The frames that showed this title from `since` on: two rows of a list can share a name. */
  const framesOf = async (title: string, since: number) =>
    ((await slow.evaluate(() => (window as unknown as { frames: Frame[] }).frames)) as Frame[]).filter(
      (frame) => frame.title === title && frame.at >= since,
    );
  const inOneGo = (frames: Frame[]) =>
    frames.length > 0 &&
    frames.every((frame) => frame.whole) &&
    new Set(frames.map((frame) => Math.round(frame.y ?? -1))).size === 1;

  // The preview. The three movies above are in this account's catalog, and lead the list.
  await slow.goto(`${base}/search?type=movie`, { waitUntil: "networkidle" });
  const preview = slow.locator("aside.preview");
  await preview.locator(".facts").waitFor();
  const rows = slow.locator(".hit");
  const nameOf = async (index: number) => (await rows.nth(index).locator(".hit-title").innerText()).trim();
  const previewParts = ['section[aria-label="Your log"]', ".facts"];
  await watch("aside.preview", "h2", ".facts", previewParts);
  // A row that is not held yet: pressed with no pointer resting on it first.
  const far = await nameOf(6);
  let since = await now();
  await rows.nth(6).locator(".c-genre").click();
  await preview.getByRole("heading", { name: far, exact: true }).waitFor();
  await Bun.sleep(SLOW_MS * 2 + 300);
  check(
    inOneGo(await framesOf(far, since)),
    "a row picked in the search results opens in the preview in one go, log and facts with its title",
  );
  // A title in the catalog: its status is there from the first frame.
  const kept1 = await nameOf(1);
  since = await now();
  await rows.nth(1).locator(".c-genre").click();
  await preview.getByRole("heading", { name: kept1, exact: true }).waitFor();
  await Bun.sleep(SLOW_MS * 2 + 300);
  const ownFrames = await framesOf(kept1, since);
  check(
    inOneGo(ownFrames) && ownFrames.every((frame) => frame.status !== null),
    "a title in the catalog opens in the preview with its status set, not set a moment later",
  );
  // The row after the picked one was fetched ahead, for the keyboard: it opens with no wait.
  await Bun.sleep(SLOW_MS * 2 + 500);
  const after = await nameOf(2);
  const pressed = await now();
  await slow.keyboard.press("j");
  await preview.getByRole("heading", { name: after, exact: true }).waitFor();
  // The heading can be there before the page has drawn the frame that shows it.
  const afterFrames = await until(
    () => framesOf(after, pressed),
    (frames) => frames.length > 0,
    2000,
  );
  const [firstFrame] = afterFrames;
  check(
    firstFrame && firstFrame.at - pressed < SLOW_MS && inOneGo(afterFrames),
    `the next row down opens with no wait for the server (${Math.round((firstFrame?.at ?? 0) - pressed)} ms)`,
  );

  // The title page, from the search results: a title this account has no entry for and the
  // preview has not shown. Its page is drawn whole, with no wait for an entry there is none of.
  const plain = await slow.evaluate(() =>
    [...document.querySelectorAll(".hit")].findIndex(
      (row, index) => index > 8 && row.querySelector(".hit-yours button"),
    ),
  );
  const plainName = await nameOf(plain);
  since = await now();
  await watch("main", "h1.page-title", ".split", ['section[aria-label="Your log"]']);
  await rows.nth(plain).locator(".hit-title").click();
  await slow.getByRole("heading", { name: plainName, level: 1 }).waitFor();
  await Bun.sleep(SLOW_MS * 2 + 300);
  check(
    inOneGo(await framesOf(plainName, since)),
    "a title opened from the search results is drawn in one go, its log in place",
  );
  // And one that is in the catalog: its page waits for its entry and is drawn with it.
  await slow.goBack();
  await rows.nth(0).waitFor();
  await watch("main", "h1.page-title", ".split", ['section[aria-label="Your log"]']);
  const kept0 = await nameOf(0);
  since = await now();
  await rows.nth(0).locator(".hit-title").click();
  await slow.getByRole("heading", { name: kept0, level: 1 }).waitFor();
  await Bun.sleep(SLOW_MS * 2 + 300);
  const keptFrames = await framesOf(kept0, since);
  check(
    inOneGo(keptFrames) && keptFrames.every((frame) => frame.status !== null),
    "a title in the catalog is drawn with its status set",
  );
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** A tab that was open before a deploy. */
async function tabFromBefore(browser: Browser, check: Check) {
  // A tab opened before a deploy. The script of a page it has not been to is gone from the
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
}

/** The first visit of someone new. */
async function firstVisit(browser: Browser, check: Check) {
  // Someone new: the home page sends them to the welcome once, their pick lands in the catalog
  // as done, and the home page is theirs after that.
  const newcomer = await newPerson("new");
  const { page: hello, errors } = await newWindow(browser, newcomer);
  await hello.goto(base, { waitUntil: "networkidle" });
  check(new URL(hello.url()).pathname === "/welcome", "a first visit goes to the welcome");
  await hello.getByRole("link", { name: "Start" }).click();
  await hello.getByRole("checkbox", { name: "Movies" }).check();
  await hello.getByRole("link", { name: "Next" }).click();
  await hello.getByRole("heading", { name: "Have you finished any of these?" }).waitFor();
  const offered = hello.locator(".picks input[type=checkbox]").first();
  const pickedTitle = (await offered.getAttribute("aria-label")) as string;
  await offered.check();
  await hello.getByRole("button", { name: "Add 1" }).click();
  await hello.waitForURL((url) => url.pathname === "/");
  const [kept] = await db
    .select({ status: entries.status, marks: entries.marks })
    .from(entries)
    .where(eq(entries.userId, newcomer.userId));
  check(kept?.status === "done" && kept.marks.includes("finished"), "the title picked there is in the catalog as done, and finished");
  await hello.getByRole("link", { name: pickedTitle }).first().waitFor({ timeout: 8000 });
  await hello.goto(base, { waitUntil: "networkidle" });
  check(new URL(hello.url()).pathname === "/", "and the welcome is not shown a second time");
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** Nobody signed in. */
async function signedOut(browser: Browser, check: Check) {
  // Nobody signed in: the pages that are someone's send to the sign-in, a cookie that is not a
  // session is no session, and a provider's answer to a sign-in this browser did not start
  // signs nobody in.
  const nobody = await browser.newContext();
  const out = await nobody.newPage();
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
  // The signed-out page: its posters go by, unless less motion was asked for.
  const strip = () =>
    out.locator(".strip-run").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
  await out.goto(base, { waitUntil: "networkidle" });
  const at = await strip();
  await Bun.sleep(500);
  check((await strip()) < at, "the signed-out page's posters go by");
  await out.emulateMedia({ reducedMotion: "reduce" });
  check(
    (await strip()) === 0 && !(await out.locator(".strip .echo").first().isVisible()),
    "and stand still, each once, with less motion",
  );
  // A picked poster travels to its title's page under a mouse, and never on a touch screen, where
  // the trip stuttered.
  const trips = async (options: Parameters<typeof browser.newContext>[0]) => {
    const visitor = await browser.newContext(options);
    await visitor.addInitScript(() => {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        document.documentElement.dataset.trips = "1";
        return start(update);
      };
    });
    const p = await visitor.newPage();
    await p.goto(`${base}/search?q=the`, { waitUntil: "networkidle" });
    await p.locator('main a[href^="/title/"]').first().click();
    await p.waitForURL(/\/title\//);
    await p.locator("[data-title-poster]").first().waitFor();
    const traveled = await p.evaluate(() => document.documentElement.dataset.trips === "1");
    await visitor.close();
    return traveled;
  };
  const [mouse, touch] = await Promise.all([
    trips({ viewport: { width: 1280, height: 900 } }),
    trips({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
  ]);
  check(mouse, "a picked poster travels to its title's page");
  check(!touch, "and does not on a touch screen");
  check(
    !cookies.some((cookie) => cookie.name === "donguri-session"),
    "a sign-in answer this browser did not ask for signs nobody in",
  );
}

/** The catalog, its filters and search. */
async function catalogAndSearch(browser: Browser, check: Check) {
  const theirs = movies[2];
  await saveEntry(db, (await newPerson("other")).userId, { wikidataId: theirs.wikidataId, status: "done" });
  const { keeper, kept, home, own, errors, main, row } = await newKeeper(browser, "keeper");

  // The catalog: its own titles, by status.
  await own.goto(base, { waitUntil: "networkidle" });
  await main.getByRole("tab", { name: "All", exact: true }).waitFor({ timeout: 8000 });
  check(
    (await row(mine.wikidataId).count()) > 0 && (await row(series.wikidataId).count()) > 0,
    "the catalog lists the person's titles",
  );
  check((await row(theirs.wikidataId).count()) === 0, "and none of someone else's");
  await main.getByRole("tab", { name: "Done 1" }).click();
  await own.waitForURL((url) => url.searchParams.get("status") === "done");
  await row(later.wikidataId).first().waitFor({ state: "detached", timeout: 8000 });
  check(
    (await row(mine.wikidataId).count()) > 0 && (await row(series.wikidataId).count()) === 0,
    "a status tab keeps only the titles with that status",
  );

  // A big import, in the table: "All" shows ten of what is current, the last logged first, and
  // leads to the rest.
  await home.addCookies([{ name: "donguri-display", value: "catalog-table", url: base }]);
  const many = await db.select({ id: works.wikidataId }).from(works)
    .where(notInArray(works.wikidataId, [series, ...movies].map((work) => work.wikidataId)))
    .limit(12);
  for (const { id } of many) {
    await saveEntry(db, keeper.userId, { wikidataId: id, status: "current" }, new Date(), { loggedAt: null });
  }
  await own.goto(base, { waitUntil: "networkidle" });
  const started = main.locator("section").filter({ has: own.getByRole("heading", { name: "Current" }) });
  const going = started.locator("tbody tr");
  check(
    (await going.count()) === 10 &&
      (await going.first().locator(`a[href="/title/${series.wikidataId}"]`).count()) > 0,
    "a big import leaves ten current titles on All, the last logged first",
  );
  check((await started.getByRole("link", { name: "All 13" }).count()) === 1, "with a link to all of them");
  // The tables of "All" line up: a column they share starts at the same place in each.
  const starts = await main.locator("table.rt").evaluateAll((tables) =>
    tables.map((table) =>
      ["Type", "Year", "Genre", "Last logged", "Rating"].map((name) => {
        const head = [...table.querySelectorAll("th")].find((th) => th.textContent === name);
        return head && Math.round(head.getBoundingClientRect().left);
      }).join(" "),
    ),
  );
  check(starts.length > 1 && new Set(starts).size === 1, `the tables of All line up (${starts.join(" / ")})`);
  await main.getByRole("tab", { name: "Current 13" }).click();
  await own.waitForURL((url) => url.searchParams.get("status") === "current");
  check((await until(() => main.locator("tbody tr").count(), (n) => n === 13)) === 13, "and every one on their own tab");
  await db.delete(entries).where(
    and(eq(entries.userId, keeper.userId), inArray(entries.wikidataId, many.map(({ id }) => id))),
  );
  await home.clearCookies({ name: "donguri-display" });

  // Filters: a genre and a year in the address and on chips, which take them off again.
  const [genre] = (await db.select({ genres: works.genres }).from(works)
    .where(eq(works.wikidataId, mine.wikidataId)))[0].genres;
  await own.goto(base, { waitUntil: "networkidle" });
  await main.getByRole("button", { name: "Filters" }).locator("visible=true").click();
  if (genre) {
    await main.getByRole("combobox", { name: "Genre" }).selectOption(genre);
    await own.waitForURL((url) => url.searchParams.get("genre") === genre);
    check((await row(mine.wikidataId).count()) > 0, `the ${genre} filter keeps a title of that genre`);
  }
  await main.getByLabel("Year from").fill("9000");
  await main.getByLabel("Year from").press("Enter");
  await main.getByText("No titles here.").first().waitFor({ timeout: 8000 });
  check(
    (await main.getByRole("spinbutton").count()) === 4 && (await row(mine.wikidataId).count()) === 0,
    "a year nothing is from leaves the catalog empty, and the two fields of each range in place",
  );
  await main.getByRole("button", { name: "From 9000" }).click();
  await row(mine.wikidataId).first().waitFor({ timeout: 8000 });
  check((await main.getByLabel("Year from").inputValue()) === "", "its chip takes the year off");
  if (genre) await main.getByRole("button", { name: "Clear all" }).click();
  await main.getByRole("tab", { name: "All", exact: true }).waitFor({ timeout: 8000 });
  check(new URL(own.url()).search === "", "Clear all leaves no filter in the address");

  // Something new on a followed series: marked in the catalog until its page is opened.
  await db.update(entries).set({ seen: { seasons: 0, episodes: 0, volumes: 0, dates: 0 } })
    .where(and(eq(entries.userId, keeper.userId), eq(entries.wikidataId, series.wikidataId)));
  await own.goto(base, { waitUntil: "networkidle" });
  const marks = main.locator(".new");
  check((await marks.count()) > 0, "a series with a new season is marked");
  await row(series.wikidataId).first().click();
  await until(() => kept(series.wikidataId), (entry) => (entry?.seen?.seasons ?? 0) > 0);
  await own.goto(base, { waitUntil: "networkidle" });
  check((await marks.count()) === 0, "and no longer once its page was opened");

  // Search: the box in the header finds a title by name, a type narrows it, Add adds it.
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
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** An episode logged, and what comes with Plus. */
async function episodesAndPlus(browser: Browser, check: Check) {
  const { keeper, kept, session, own, errors, main, row } = await newKeeper(browser, "plus");

  // The title page: the next episode of a current series, and taking a title out.
  await own.goto(`${base}/title/${series.wikidataId}`, { waitUntil: "networkidle" });
  await own.getByRole("button", { name: "Log next episode" }).click();
  const logged = await until(
    () => kept(series.wikidataId),
    (entry) => JSON.stringify(entry?.times.at(-1)?.episodes ?? {}).length > 2,
  );
  check(
    JSON.stringify(logged?.times.at(-1)?.episodes ?? {}).length > 2 && logged?.status === "current",
    "Log next episode marks one episode of the series watched",
  );
  // What comes with Plus is locked, and leads to the plans. Then it is paid for.
  await own.goto(`${base}/settings`, { waitUntil: "networkidle" });
  check((await own.getByRole("radio", { name: "Warm Paper" }).count()) === 0, "a paid theme cannot be picked without Plus");
  for (const [name, open] of [
    ["a locked theme", () => own.getByRole("link", { name: "Warm Paper" }).click()],
    ["a locked sound", () => own.getByRole("link", { name: "Fountain Pen" }).click()],
    ["the stats", () => own.goto(`${base}/stats`)],
    ["a year in review", () => own.goto(`${base}/year/${new Date().getFullYear()}`)],
  ] as const) {
    await own.goto(`${base}/settings`, { waitUntil: "networkidle" });
    await open();
    const there = await until(async () => new URL(own.url()).pathname, (path) => path === "/plus");
    check(there === "/plus", `${name} leads to the plans`);
  }
  await own.getByRole("heading", { name: "Plans" }).waitFor();
  // A paid look written into the cookie by hand: the server draws the page without it.
  const dressed = async () => {
    const cookie = `donguri-session=${session}; donguri-display=theme-paper.sounds-pen`;
    const answer = await fetch(`${base}/settings`, { headers: { cookie } });
    const theme = /data-theme="(\w+)"/.exec(await answer.text())?.[1];
    return `${theme} ${answer.headers.getSetCookie().find((set) => set.startsWith("donguri-display")) ?? "kept"}`;
  };
  const without = await dressed();
  check(/^dark .*theme-dark\.sounds-default/.test(without), `a paid look in the cookie is taken off by the server (${without.slice(0, 20)})`);
  await plusFor(keeper.userId);

  check((await dressed()) === "paper kept", "and is worn from the first byte with Plus");

  // That change is today's: the streak starts, and the stats show the day.
  await own.goto(`${base}/profile`, { waitUntil: "networkidle" });
  check(await own.getByText("1 day", { exact: true }).isVisible(), "a change starts a streak on the profile");
  await own.goto(`${base}/stats`, { waitUntil: "networkidle" });
  await own.getByRole("slider", { name: "Changes a day, over a year" }).focus();
  check(
    /^[1-9]\d* changes? on /.test(await own.locator("output.tip").first().innerText()),
    "the stats read out what was changed today",
  );

  // The figures come from the server, which asks who it is: the very request that brings them
  // here brings nothing to someone without Plus, and nothing to nobody.
  const free = await newPerson("free");
  await own.goto(`${base}/profile`, { waitUntil: "networkidle" });
  await own.evaluate(() => indexedDB.databases().then((all) => all.map(({ name }) => indexedDB.deleteDatabase(name ?? ""))));
  await own.reload({ waitUntil: "networkidle" });
  const asked: { url: string; headers: Record<string, string>; status: number; body: string }[] = [];
  own.on("response", async (response) => {
    const request = response.request();
    if (!request.url().includes("/_serverFn/")) return;
    const body = await response.text().catch(() => "");
    const { cookie: _, ...headers } = await request.allHeaders();
    asked.push({ url: request.url(), headers, status: response.status(), body });
  });
  await main.locator('a[href="/stats"]').first().click();
  const figures = await until(async () => asked.find(({ body }) => body.includes("lengths")), Boolean);
  check(figures?.status === 200, "the stats are read from the server");
  if (figures) {
    const plain = Object.fromEntries(Object.entries(figures.headers).filter(([name]) => !name.startsWith(":")));
    // The framework sends a refusal with status 200, so what counts is what is in the answer.
    const ask = (cookie: string) =>
      fetch(figures.url, { headers: { ...plain, cookie } }).then((answer) => answer.text());
    check((await ask(`donguri-session=${session}`)).includes("lengths"), "asked again as the same person, it answers");
    const refused = await ask(`donguri-session=${await createSession(db, free)}`);
    check(refused.includes("NEEDS_PLUS") && !refused.includes("lengths"), "it refuses them to someone without Plus");
    const nobody = await ask("");
    check(nobody.includes("Not authenticated") && !nobody.includes("lengths"), "and to someone not signed in");
  }
  // Once seen, the figures wait for nothing: here the server never answers again.
  const thisYear = String(new Date().getFullYear());
  await main.locator(`a[href="/year/${thisYear}"]`).click();
  await own.getByRole("heading", { name: thisYear, level: 1 }).waitFor();
  await own.waitForLoadState("networkidle");
  await own.route("**/_serverFn/**", () => {});
  await main.locator('a[href="/stats"]').click();
  const drawn = await own.getByRole("slider").first().waitFor({ timeout: 2000 }).then(() => true, () => false);
  check(drawn, "the stats open again with no answer from the server");
  await main.locator(`a[href="/year/${thisYear}"]`).click();
  const again = await own.getByRole("heading", { name: thisYear, level: 1 }).waitFor({ timeout: 2000 }).then(() => true, () => false);
  check(again, "and so does the year");
  await own.unroute("**/_serverFn/**");
  await own.goto(`${base}/year/${new Date().getFullYear()}`, { waitUntil: "networkidle" });
  check((await row(mine.wikidataId).count()) > 0, "the year in review shows a title done this year");
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** The times of a title, the catalog as a file, and importing one. */
async function timesAndFiles(browser: Browser, check: Check) {
  const { keeper, kept, own, errors, row } = await newKeeper(browser, "files");
  await saveEntry(db, keeper.userId, { wikidataId: added.wikidataId, status: "next" });
  await plusFor(keeper.userId);

  // A film gone through twice, each time with its day and rating, and a note on it.
  await own.goto(`${base}/title/${mine.wikidataId}`, { waitUntil: "networkidle" });
  const before = await kept(mine.wikidataId);
  await own.getByRole("radio", { name: "Done", exact: true }).click();
  await until(() => kept(mine.wikidataId), (entry) => entry?.status === "done");
  await own.getByRole("button", { name: "Again", exact: true }).click();
  await own.getByLabel("Time 1 end").fill("2019-05-04");
  await own.getByLabel("Time 1 rating").fill("60");
  await own.getByLabel("Time 2 rating").fill("85");
  const twice = await until(
    () => kept(mine.wikidataId),
    (entry) => entry?.rating === 85 && entry.times[0]?.finishedOn === "2019-05-04",
  );
  check(
    twice?.status === "done" && twice.times.length === 2 && twice.times[0].rating === 60,
    `Again keeps both times, and the newest rating is the title's (${JSON.stringify(twice?.times)})`,
  );
  check(
    (await own.locator(".logfoot").innerText()).includes("2 times · 2019 · today"),
    "and the log says when",
  );
  await own.getByRole("button", { name: "Add note" }).click();
  await own.getByRole("textbox", { name: "Note" }).fill("The one with the horse.");
  await own.getByRole("button", { name: "Save", exact: true }).click();
  const noted = await until(() => kept(mine.wikidataId), (entry) => !!entry?.note);
  check(noted?.note === "The one with the horse." && !noted.notePublic, "a note is kept, private");
  await own.getByText("The one with the horse.").waitFor();
  // Put back as it was, for the checks that follow.
  if (before) await saveEntry(db, keeper.userId, before);

  await own.goto(`${base}/title/${added.wikidataId}`, { waitUntil: "networkidle" });
  await own.getByRole("button", { name: "Remove", exact: true }).click();
  const removed = await until(() => kept(added.wikidataId), (entry) => entry === null);
  check(removed === null, "Remove takes the title out of the catalog");
  check((await kept(mine.wikidataId)) !== null, "and leaves the others in");

  // Settings: the catalog as a file, in both forms.
  await own.goto(`${base}/settings`, { waitUntil: "networkidle" });
  const fileFrom = async (form: string) => {
    const [download] = await Promise.all([
      own.waitForEvent("download"),
      own.getByLabel("Export as").selectOption({ label: form }),
    ]);
    return Bun.file(await download.path()).text();
  };
  const ours = [mine.wikidataId, later.wikidataId, series.wikidataId];
  const json = await fileFrom("JSON");
  const records: unknown[] = JSON.parse(json).records;
  check(
    records.length === 3 && ours.every((id) => json.includes(id)),
    `the JSON file holds the three titles (it holds ${records.length})`,
  );
  const csv = (await fileFrom("CSV")).trim().split("\r\n");
  check(
    csv.length === 4 && ours.every((id) => csv.some((line) => line.startsWith(`${id},`))),
    `the CSV file holds a heading and the three titles (it has ${csv.length} lines)`,
  );

  // Importing: a file from elsewhere is read here, shown first, written, and taken back.
  const [known] = await db
    .select({ id: works.wikidataId, imdb: workExternalIds.value })
    .from(works)
    .innerJoin(workExternalIds, eq(workExternalIds.workId, works.id))
    .where(and(eq(workExternalIds.source, "imdb"), eq(works.kind, "movie"), ne(works.wikidataId, mine.wikidataId)))
    .orderBy(desc(works.sitelinks))
    .limit(1);
  await db
    .delete(entries)
    .where(and(eq(entries.userId, keeper.userId), eq(entries.wikidataId, known.id)));
  const sent: string[] = [];
  own.on("request", (request) => sent.push(request.postData() ?? ""));
  await own.goto(`${base}/profile`, { waitUntil: "networkidle" });
  await own.getByRole("button", { name: "Import", exact: true }).click();
  await own.getByRole("dialog").getByRole("button", { name: "Pick a file" }).waitFor();
  check(true, "Import on the profile asks where from");
  // Reached by a link, the catalog is read by the browser, which saves a copy of it. The page
  // for importing, then opened by itself, has only that copy to go by.
  await own.goto(`${base}/import`, { waitUntil: "networkidle" });
  const toCatalog = own.getByRole("banner").getByRole("link", { name: "Catalog" });
  await toCatalog.click();
  await row(mine.wikidataId).first().waitFor({ timeout: 8000 });
  await own.waitForLoadState("networkidle");
  await own.goto(`${base}/import`, { waitUntil: "networkidle" });
  await own.locator("input[type=file]").setInputFiles({
    name: "ratings.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Const,Your Rating,Date Rated,Title,Title Type,Year,Secret\n${known.imdb},9,2024-01-01,Anything,Movie,1901,unsent\ntt000,8,2024-01-01,Zzyx Of Nowhere,Movie,1901,unsent\n`,
    ),
  });
  await own.getByText("Zzyx Of Nowhere (1901)").waitFor();
  check((await kept(known.id)) === null, "an import shows what it found before it writes anything");
  await own.getByRole("button", { name: "Import 1 title" }).click();
  const imported = await until(() => kept(known.id), (entry) => entry !== null);
  check(imported?.status === "done" && imported.rating === 90, "then adds it, with its rating");
  check(!sent.some((body) => body.includes("unsent")), "and the file itself is never sent");
  await own.getByRole("main").getByRole("link", { name: "Catalog" }).click();
  await own.waitForURL(`${base}/`);
  const inCatalog = await until(() => row(known.id).count(), (found) => found > 0, 4000);
  check(inCatalog > 0, "the catalog has it at once, with no reload");
  await own.goto(`${base}/import`, { waitUntil: "networkidle" });
  await own.getByRole("button", { name: "Undo" }).click();
  await own.getByRole("button", { name: "Undo" }).waitFor({ state: "detached" });
  check((await kept(known.id)) === null, "undoing takes it out again");
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

/** The look, the language, signing out and deleting the account. */
async function lookAndAccount(browser: Browser, check: Check) {
  const other = await newPerson("bystander");
  await saveEntry(db, other.userId, { wikidataId: third, status: "done" });
  const { keeper, session, home, own, errors, main } = await newKeeper(browser, "account");
  await plusFor(keeper.userId);

  // A theme and a sound pack: worn at once, and by the server's first byte from then on.
  await own.goto(`${base}/settings`, { waitUntil: "networkidle" });
  await own.getByRole("radio", { name: "Warm Paper" }).click();
  await own.getByRole("radio", { name: "Fountain Pen" }).click();
  const worn = () => own.evaluate(() => document.documentElement.dataset.theme);
  check((await until(worn, (theme) => theme === "paper", 2000)) === "paper", "a picked theme is worn at once");
  const first = await home.request.get(`${base}/settings`);
  check(/<html[^>]*data-theme="paper"/.test(await first.text()), "and the server draws the next page in it");
  await own.reload({ waitUntil: "networkidle" });
  check(
    (await worn()) === "paper" && (await own.getByRole("radio", { name: "Fountain Pen" }).isChecked()),
    "both are still picked after a reload",
  );

  // Reloading a page that offers Back: the browser draws what the server drew.
  await own.getByRole("banner").getByRole("link", { name: "Search", exact: true }).click();
  await own.waitForURL(`${base}/search`);
  await main.locator('a[href^="/title/"]').first().click();
  await own.waitForURL("**/title/**");
  await own.reload({ waitUntil: "networkidle" });
  check(
    (await until(() => own.getByRole("button", { name: "Back" }).count(), (n) => n > 0)) > 0,
    "Back is still offered after a reload",
  );
  check(errors.length === 0, "and the page is not drawn twice for it");

  // The language: the browser's own, then the one picked, drawn by the server either way.
  const brazil = await browser.newContext({ locale: "pt-BR", viewport: { width: 1280, height: 900 } });
  await brazil.addCookies([{ name: "donguri-session", value: session, url: base }]);
  const inPortuguese = await brazil.newPage();
  inPortuguese.on("pageerror", (error) => errors.push(String(error)));
  inPortuguese.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await inPortuguese.goto(`${base}/settings`, { waitUntil: "networkidle" });
  const heading = () => inPortuguese.getByRole("heading", { level: 1 }).innerText();
  check((await heading()) === "Ajustes", "a Portuguese browser gets Portuguese pages");
  await inPortuguese.getByRole("radio", { name: "English" }).click();
  check((await until(heading, (text) => text === "Settings")) === "Settings", "picking English changes the page");
  const drawn = await (await brazil.request.get(`${base}/settings`)).text();
  check(/<html[^>]*lang="en-US"/.test(drawn), "and the server draws the next page in it");
  await brazil.close();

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
  const { page: last, errors: lastErrors } = await newWindow(browser, keeper);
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
  check((await savedBy(other.userId, third)) !== null, "and nobody else's");
  errors.push(...lastErrors);
  check(errors.length === 0, `no errors on those pages${listed(errors)}`);
}

const sections: Record<string, (browser: Browser, check: Check) => Promise<void>> = {
  "the log on the title page": titleLogs,
  "one title to the next, slowly": inOneGoWhenSlow,
  "a tab from before a deploy": tabFromBefore,
  "someone new": firstVisit,
  "signed out": signedOut,
  "the catalog and search": catalogAndSearch,
  "episodes and Plus": episodesAndPlus,
  "times, files and importing": timesAndFiles,
  "the look and the account": lookAndAccount,
};

let failed = 0;
/** Run one section and print its lines. One that stops halfway has failed; the others go on. */
async function run(name: string, section: (typeof sections)[string], browser: Browser) {
  const started = performance.now();
  const lines: string[] = [];
  const check: Check = (ok, message) => {
    if (!ok) failed++;
    lines.push(`  ${ok ? "ok  " : "FAIL"}  ${message}`);
  };
  try {
    await section(browser, check);
  } catch (error) {
    check(false, `stopped here: ${error instanceof Error ? error.stack : error}`);
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log([`${name} (${seconds} s)`, ...lines].join("\n"));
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

try {
  const browser = await chromium.launch();
  await Promise.all(Object.entries(sections).map(([name, section]) => run(name, section, browser)));
  await browser.close();
} finally {
  for (const userId of people) await deleteUser(db, userId);
  server.kill();
}

if (failed > 0) {
  console.error(`${failed} browser check(s) failed`);
  process.exit(1);
}
console.log("  the title page, an old tab, the welcome, the catalog and the account all hold");
process.exit(0);
