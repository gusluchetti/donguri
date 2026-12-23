import { describe, expect, it } from "vitest";
import type { ChangedTitle } from "./changes";
import { failuresOf, mailSettings, type Report, renderReport, sendMail } from "./report";

describe("mailSettings", () => {
  it("is off unless all three are set", () => {
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c" })).toBeNull();
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c", REPORT_TO: " " })).toBeNull();
    expect(mailSettings({ RESEND_API_KEY: "k", REPORT_FROM: "a@b.c", REPORT_TO: "d@e.f" })).toEqual(
      { apiKey: "k", from: "a@b.c", to: "d@e.f" },
    );
  });
});

const run = (stage: string, at: string, error: string | null = null) => ({
  stage,
  startedAt: new Date(at),
  ok: error === null,
  counts: error === null ? { until: at } : {},
  error,
});

describe("failuresOf", () => {
  it("tells which failed runs a later one has caught up with", () => {
    const caughtUp = (...runs: Parameters<typeof failuresOf>[0]) =>
      failuresOf(runs).map((failure) => failure.caughtUp?.toISOString() ?? null);
    const failed = run("update", "2026-12-22T17:15:00Z", "cut short");
    const later = run("update", "2026-12-22T21:34:00Z");
    expect(failuresOf([failed, later])).toEqual([
      { stage: "update", at: failed.startedAt, reason: "cut short", caughtUp: later.startedAt },
    ]);
    // An earlier run, another stage and a partial run (--limit) do not make up for it.
    expect(caughtUp(run("update", "2026-12-22T09:15:00Z"), failed)).toEqual([null]);
    expect(caughtUp(failed, run("reconcile", "2026-12-23T04:45:00Z"))).toEqual([null]);
    expect(caughtUp(failed, { ...later, counts: {} })).toEqual([null]);
  });
});

describe("renderReport", () => {
  const dune: ChangedTitle = {
    wikidataId: "Q1",
    title: "Dune",
    type: "movie",
    year: "2021",
    changes: [
      {
        wikidataId: "Q1",
        part: null,
        field: "release_date",
        before: "2021",
        after: "2021-10-22",
      },
      { wikidataId: "Q1", part: null, field: "cast", before: [], after: ["Zendaya"] },
    ],
  };
  const yard: ChangedTitle = {
    wikidataId: "Q2",
    title: "The Yard",
    type: "podcast",
    year: null,
    changes: [{ wikidataId: "Q2", part: null, field: "added", before: null, after: "The Yard" }],
  };
  const report: Report = {
    since: new Date("2026-12-21T11:00:03Z"),
    updates: 6,
    failures: [],
    changed: 4812,
    top: [dune, yard],
    siteUp: true,
    publicUrl: "https://donguri.app",
  };
  const failure = {
    stage: "update",
    at: new Date("2026-12-22T17:15:03Z"),
    reason: "Wikidata cut its answer short",
    caughtUp: null,
  };

  it("is the best-known titles and what changed about them, nothing else", () => {
    const { subject, text } = renderReport(report);
    expect(subject).toBe("donguri: 4,812 titles updated");
    expect(text).toBe(
      [
        "1. Dune (Movie, 2021)",
        "   Release date: 2021 → 2021-10-22",
        "   Cast: + Zendaya",
        "   https://donguri.app/title/Q1",
        "",
        "2. The Yard (Podcast)",
        "   New",
        "   https://donguri.app/title/Q2",
      ].join("\n"),
    );
    expect(renderReport({ ...report, changed: 0, top: [] }).text).toBe("No titles changed.");
  });

  it("puts what went wrong first, and in the subject", () => {
    const failed = renderReport({ ...report, failures: [failure] });
    expect(failed.subject).toBe("donguri: 4,812 titles updated, needs a look");
    expect(failed.text.split("\n\n")[0]).toBe(
      "Update failed Dec 22 17:15 UTC: Wikidata cut its answer short. Not caught up yet.",
    );

    const down = renderReport({ ...report, siteUp: false });
    expect(down.subject).toContain("needs a look");
    expect(down.text).toMatch(/^Site NOT answering\./);

    const quiet = renderReport({ ...report, updates: 0 });
    expect(quiet.subject).toContain("needs a look");
    expect(quiet.text).toMatch(/^NO catalog update has run since 2026-12-21 11:00 UTC\./);
  });

  it("names a failure a later run made up for, which needs no look", () => {
    const line = (caughtUp: string, reason = failure.reason) =>
      renderReport({
        ...report,
        failures: [{ ...failure, reason, caughtUp: new Date(caughtUp) }],
      });
    const sameDay = line("2026-12-22T21:34:27Z");
    expect(sameDay.subject).toBe("donguri: 4,812 titles updated");
    expect(sameDay.text.split("\n")[0]).toBe(
      "Update failed Dec 22 17:15 UTC: Wikidata cut its answer short. Caught up at 21:34.",
    );
    // The day when that was another one, and only the start of a long reason.
    expect(line("2026-12-23T01:15:03Z", "x".repeat(5000)).text.split("\n")[0]).toBe(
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
