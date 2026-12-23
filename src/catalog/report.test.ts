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

describe("addUp", () => {
  it("adds the runs of a stretch into one", () => {
    const sum = addUp([
      {
        stage: "update",
        ok: true,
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
      { stage: "reconcile", ok: true, counts: { removed: 2, worksInDatabase: 98 } },
      { stage: "update", ok: false, counts: {} },
      {
        stage: "update",
        ok: true,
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
      failed: 1,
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
});

describe("renderReport", () => {
  const report = {
    since: new Date("2026-12-18T11:00:04Z"),
    updates: 6,
    failed: 0,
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
    const failed = renderReport({ ...report, failed: 1 });
    expect(failed.subject).toBe("donguri: 4,812 titles updated, needs a look");
    expect(failed.text).toContain("6 catalog updates since 2026-12-18 11:00 UTC, 1 FAILED.");

    const down = renderReport({ ...report, siteVersion: null, top: [], byKind: {} });
    expect(down.subject).toContain("needs a look");
    expect(down.text).toContain("Site NOT answering.");
    expect(down.text).not.toContain("Best known");

    const quiet = renderReport({ ...report, updates: 0, added: 0, changed: 0, top: [] });
    expect(quiet.text).toContain("NO catalog update has run since 2026-12-18 11:00 UTC.");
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
