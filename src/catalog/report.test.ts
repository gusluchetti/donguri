import { describe, expect, it } from "vitest";
import type { works } from "~/db/schema";
import { addUp, mailSettings, renderReport, sendMail, whatChanged } from "./report";

type Work = typeof works.$inferSelect;
const work = (over: Partial<Work>): Work =>
  ({
    wikidataId: "Q1",
    kind: "movie",
    type: "movie",
    title: "Dune",
    genres: ["scifi"],
    ...over,
  }) as Work;

describe("mailSettings", () => {
  it("is off unless all three are set", () => {
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c" })).toBeNull();
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c", REPORT_TO: " " })).toBeNull();
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c", REPORT_TO: "d@e.f" })).toEqual(
      { apiKey: "k", from: "a@b.c", to: "d@e.f" },
    );
  });
});

describe("whatChanged", () => {
  it("names the parts that differ", () => {
    const after = work({ title: "Dune: Part One", genres: ["scifi", "adventure"] });
    expect(whatChanged(work({}), after)).toEqual(["title", "genres"]);
  });

  it("says so when nothing on the work itself moved", () => {
    expect(whatChanged(work({}), work({}))).toEqual(["names, links or credits"]);
  });
});

const dune = { wikidataId: "Q1", title: "Dune", kind: "Movie", year: "2021", score: 0.99 };
const yard = { wikidataId: "Q2", title: "The Yard", kind: "Podcast", year: null, score: 0.7 };

const run = (stage: string, at: string, error: string | null = null) => ({
  stage,
  startedAt: new Date(at),
  ok: error === null,
  counts: error === null ? { until: at } : {},
  error,
});

describe("addUp", () => {
  it("adds the runs of a stretch into one", () => {
    const sum = addUp([
      {
        ...run("update", "2026-12-21T17:15:00Z"),
        counts: {
          added: 2,
          changed: 10,
          removed: 1,
          worksInDatabase: 100,
          byKind: { Movie: 8, TV: 4 },
          top: [
            { ...dune, changes: ["genres"] },
            { ...yard, changes: [] },
          ],
        },
      },
      {
        ...run("reconcile", "2026-12-22T04:45:00Z"),
        counts: { removed: 2, worksInDatabase: 98 },
      },
      run("update", "2026-12-22T17:15:00Z", "cut short"),
      {
        ...run("update", "2026-12-22T21:34:00Z"),
        counts: {
          added: 1,
          changed: 3,
          removed: 0,
          worksInDatabase: 99,
          byKind: { Movie: 4 },
          top: [
            { ...dune, changes: ["title", "genres"] },
            { ...yard, changes: ["description"] },
          ],
        },
      },
    ]);
    expect(sum).toMatchObject({
      updates: 3,
      added: 3,
      changed: 13,
      removed: 3,
      total: 99,
      byKind: { Movie: 12, TV: 4 },
    });
    // Best known first; a title's changes are gathered, and new stays new.
    expect(sum.top).toEqual([
      { ...dune, changes: ["genres", "title"] },
      { ...yard, changes: [] },
    ]);
  });

  it("tells which failed runs a later one has caught up with", () => {
    const caughtUp = (...runs: Parameters<typeof addUp>[0]) =>
      addUp(runs).failures.map((failure) => failure.caughtUp?.toISOString() ?? null);
    const failed = run("update", "2026-12-22T17:15:00Z", "cut short");
    const later = run("update", "2026-12-22T21:34:00Z");
    expect(addUp([failed, later]).failures).toEqual([
      { stage: "update", at: failed.startedAt, reason: "cut short", caughtUp: later.startedAt },
    ]);
    // An earlier run, another stage and a partial run (--limit) do not make up for it.
    expect(caughtUp(run("update", "2026-12-22T09:15:00Z"), failed)).toEqual([null]);
    expect(caughtUp(failed, run("reconcile", "2026-12-23T04:45:00Z"))).toEqual([null]);
    expect(caughtUp(failed, { ...later, counts: {} })).toEqual([null]);
  });
});

describe("renderReport", () => {
  const report = {
    since: new Date("2026-12-18T11:00:04Z"),
    updates: 6,
    failures: [],
    added: 640,
    changed: 4172,
    removed: 5,
    total: 1_161_672,
    byKind: { TV: 801, Movie: 2012 },
    top: [
      { ...dune, changes: ["genres"] },
      { ...yard, changes: [] },
    ],
    siteVersion: "c20a91b",
    databaseBytes: 6.1 * 1024 ** 3,
    publicUrl: "https://donguri.app",
  };

  it("fits what happened in a few lines", () => {
    const { subject, text } = renderReport(report);
    expect(subject).toBe("donguri: 4,812 titles updated");
    expect(text).toBe(
      [
        "6 catalog updates since 2026-12-18 11:00 UTC, all fine.",
        "",
        "4,812 titles updated: 640 new, 4,172 changed. 5 removed.",
        "Movie 2,012, TV 801",
        "1,161,672 titles in the catalog.",
        "",
        "Best known",
        "1. Dune (Movie, 2021): genres",
        "   https://donguri.app/title/Q1",
        "2. The Yard (Podcast): new",
        "   https://donguri.app/title/Q2",
        "",
        "Site up, version c20a91b. Database 6.1 GB.",
      ].join("\n"),
    );
  });

  it("says in the subject when something needs a look", () => {
    const failure = {
      stage: "update",
      at: new Date("2026-12-19T17:15:03Z"),
      reason: "Wikidata cut its answer short",
      caughtUp: null,
    };
    const failed = renderReport({ ...report, failures: [failure] });
    expect(failed.subject).toBe("donguri: 4,812 titles updated, needs a look");
    expect(failed.text).toContain(
      [
        "6 catalog updates since 2026-12-18 11:00 UTC, 1 FAILED.",
        "Update failed Dec 19 17:15 UTC: Wikidata cut its answer short. Not caught up yet.",
        "",
      ].join("\n"),
    );

    const down = renderReport({ ...report, siteVersion: null, top: [], byKind: {} });
    expect(down.subject).toContain("needs a look");
    expect(down.text).toContain("Site NOT answering.");
    expect(down.text).not.toContain("Best known");

    const quiet = renderReport({ ...report, updates: 0, added: 0, changed: 0, top: [] });
    expect(quiet.text).toContain("NO catalog update has run since 2026-12-18 11:00 UTC.");
  });
});

describe("a failure a later run made up for", () => {
  const line = (caughtUp: string, reason = "Wikidata cut its answer short") =>
    renderReport({
      since: new Date("2026-12-21T11:00:03Z"),
      updates: 7,
      failures: [
        {
          stage: "update",
          at: new Date("2026-12-22T17:15:03Z"),
          reason,
          caughtUp: new Date(caughtUp),
        },
      ],
      added: 425,
      changed: 9005,
      removed: 52,
      total: null,
      byKind: {},
      top: [],
      siteVersion: "c20a91b",
      databaseBytes: 0,
      publicUrl: "https://donguri.app",
    });

  it("is named with its reason, and needs no look", () => {
    const { subject, text } = line("2026-12-22T21:34:27Z");
    expect(subject).toBe("donguri: 9,430 titles updated");
    expect(text.split("\n").slice(0, 2)).toEqual([
      "7 catalog updates since 2026-12-21 11:00 UTC, 1 failed.",
      "Update failed Dec 22 17:15 UTC: Wikidata cut its answer short. Caught up at 21:34.",
    ]);
  });

  it("gives the day when that was another one, and only the start of a long reason", () => {
    const { text } = line("2026-12-23T01:15:03Z", "x".repeat(5000));
    expect(text.split("\n")[1]).toBe(
      `Update failed Dec 22 17:15 UTC: ${"x".repeat(200)}. Caught up Dec 23 01:15.`,
    );
  });
});

describe("sendMail", () => {
  const settings = { apiKey: "key", from: "donguri <a@b.c>", to: "d@e.f" };
  const mail = { subject: "s", text: "t" };

  it("posts the email to Resend", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    await sendMail(settings, mail, async (url, init) => {
      calls.push({ url, init });
      return Response.json({ id: "1" });
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(new Headers(calls[0].init?.headers).get("Authorization")).toBe("Bearer key");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      from: "donguri <a@b.c>",
      to: ["d@e.f"],
      subject: "s",
      text: "t",
    });
  });

  it("fails with Resend's answer when it refuses", async () => {
    const refuse = async () => new Response('{"message":"bad key"}', { status: 401 });
    await expect(sendMail(settings, mail, refuse)).rejects.toThrow("401");
  });
});
