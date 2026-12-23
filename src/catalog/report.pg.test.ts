import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { catalogChanges, importRuns, workPopularity, works } from "~/db/schema";
import { type Change, recordChanges } from "./changes";
import { reportStage } from "./report";
import { recordRun } from "./runs";

// Made-up items: one the update edits, one it adds, one it changes and changes back.
const EDITED = "Q990000000041";
const NEW = "Q990000000042";
const SAME = "Q990000000043";
const ALL = [EDITED, NEW, SAME];
const settings = { apiKey: "k", from: "a@b.c", to: "d@e.f" };
const log = () => {};

const clear = async () => {
  const db = getDb();
  await db.delete(works).where(inArray(works.wikidataId, ALL));
  await db.delete(catalogChanges);
  await db.delete(importRuns).where(inArray(importRuns.stage, ["update", "reconcile", "report"]));
};

beforeAll(async () => {
  await clear();
  const rows = await getDb()
    .insert(works)
    .values([
      { wikidataId: EDITED, kind: "movie", type: "movie", title: "New Title" },
      { wikidataId: NEW, kind: "tv", type: "anime", title: "Brand New" },
      { wikidataId: SAME, kind: "movie", type: "movie", title: "Untouched" },
    ])
    .returning();
  const scores: Record<string, number> = { [NEW]: 0.9, [EDITED]: 0.5, [SAME]: 0.99 };
  await getDb()
    .insert(workPopularity)
    .values(rows.map((w) => ({ workId: w.id, type: w.type, score: scores[w.wikidataId] })));
});
afterAll(clear);

describe("the email about the catalog", () => {
  it("covers the runs since the last one mailed, and only those", async () => {
    const change = (wikidataId: string, field: string, before: string | null, after: string) =>
      ({ wikidataId, part: null, field, before, after }) satisfies Change;
    await recordChanges([
      change(EDITED, "title", "Old Title", "Newer Title"),
      change(EDITED, "title", "Newer Title", "New Title"),
      change(NEW, "added", null, "Brand New"),
      change(SAME, "title", "Untouched", "Vandalized"),
      change(SAME, "title", "Vandalized", "Untouched"),
    ]);
    // One the last email already told.
    await getDb()
      .insert(catalogChanges)
      .values({ ...change(EDITED, "description", null, "Told"), at: new Date(Date.now() - 1e8) });

    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const run = (stage: string, startedAt: Date, counts = {}) =>
      recordRun({ stage, startedAt, durationMs: 1000, ok: true, counts });
    // An update the last email already covered, that email, then what is still to tell: an update
    // that failed and the one that caught up.
    await run("update", hoursAgo(30), {});
    await run("report", hoursAgo(24), { sent: 1 });
    await recordRun({
      stage: "update",
      startedAt: hoursAgo(16),
      durationMs: 1000,
      ok: false,
      counts: {},
      error: "Wikidata cut its answer short",
    });
    await run("update", hoursAgo(8), { until: "now" });

    const sent: { subject: string; text: string }[] = [];
    const counts = await reportStage({ log }, settings, async (url, init) => {
      if (url.endsWith("/api/health")) return Response.json({ version: "abc1234" });
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ id: "1" });
    });
    expect(counts).toEqual({ sent: 1, runs: 2 });
    expect(sent[0].subject).toBe("donguri: 3 titles updated");
    const [problems, ...titles] = sent[0].text.split("\n\n");
    expect(problems).toMatch(
      /^Update failed .+ UTC: Wikidata cut its answer short\. Caught up .+\.$/,
    );
    // Best known first; two edits are one change, and one undone again is none.
    expect(titles.map((title) => title.split("\n").slice(0, -1))).toEqual([
      ["1. Brand New (Anime)", "   New"],
      ["2. New Title (Movie)", "   Title: Old Title → New Title"],
    ]);
  });

  it("fails when the email cannot be sent, so the next one covers the same stretch", async () => {
    const refuse = async () => new Response("no", { status: 500 });
    await expect(reportStage({ log }, settings, refuse)).rejects.toThrow("Resend answered 500");
  });

  it("does nothing without its settings", async () => {
    const never = async () => {
      throw new Error("asked the network");
    };
    expect(await reportStage({ log }, null, never)).toEqual({ sent: 0 });
  });
});
