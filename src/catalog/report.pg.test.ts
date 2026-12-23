import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { importRuns, workPopularity, works } from "~/db/schema";
import { reportStage, storedWorks, summarize } from "./report";
import { recordRun } from "./runs";

// Made-up items: one the update edits, one it adds, one it leaves alone.
const EDITED = "Q990000000041";
const NEW = "Q990000000042";
const SAME = "Q990000000043";
const ALL = [EDITED, NEW, SAME];
const settings = { apiKey: "k", from: "a@b.c", to: "d@e.f" };
const log = () => {};

const clear = async () => {
  const db = getDb();
  await db.delete(works).where(inArray(works.wikidataId, ALL));
  await db.delete(importRuns).where(inArray(importRuns.stage, ["update", "reconcile", "report"]));
};

beforeAll(async () => {
  await clear();
  await getDb()
    .insert(works)
    .values([
      { wikidataId: EDITED, kind: "movie", type: "movie", title: "Old Title", importHash: "a" },
      { wikidataId: SAME, kind: "movie", type: "movie", title: "Untouched", importHash: "s" },
    ]);
});
afterAll(clear);

describe("the email about the catalog", () => {
  it("covers the runs since the last one mailed, and only those", async () => {
    const db = getDb();
    const before = await storedWorks(ALL);
    expect([...before.keys()].sort()).toEqual([EDITED, SAME]);

    // What an update does: one work written again with a new hash, one arrives.
    await db
      .update(works)
      .set({ title: "New Title", genres: ["drama"], importHash: "b" })
      .where(eq(works.wikidataId, EDITED));
    const [added] = await db
      .insert(works)
      .values({
        wikidataId: NEW,
        kind: "tv",
        type: "anime",
        title: "Brand New",
        importHash: "n",
      })
      .returning();
    await db.insert(workPopularity).values({ workId: added.id, type: "anime", score: 0.9 });

    const summary = await summarize(ALL, before);
    expect(summary).toMatchObject({ added: 1, changed: 1, byKind: { Anime: 1, Movie: 1 } });
    expect(summary.top).toEqual([
      { wikidataId: NEW, title: "Brand New", kind: "Anime", year: null, changes: [], score: 0.9 },
      {
        wikidataId: EDITED,
        title: "New Title",
        kind: "Movie",
        year: null,
        changes: ["title", "genres"],
        score: 0,
      },
    ]);

    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const run = (stage: string, startedAt: Date, counts = {}) =>
      recordRun({ stage, startedAt, durationMs: 1000, ok: true, counts });
    // An update the last email already covered, that email, then what is still to tell: an update
    // that failed and the one that caught up.
    await run("update", hoursAgo(30), { added: 500, changed: 500, removed: 0 });
    await run("report", hoursAgo(24), { sent: 1 });
    await recordRun({
      stage: "update",
      startedAt: hoursAgo(16),
      durationMs: 1000,
      ok: false,
      counts: {},
      error: "Wikidata cut its answer short",
    });
    await run("update", hoursAgo(8), { ...summary, removed: 2, worksInDatabase: 3, until: "now" });

    const sent: { subject: string; text: string }[] = [];
    const counts = await reportStage({ log }, settings, async (url, init) => {
      if (url.endsWith("/api/health")) return Response.json({ version: "abc1234" });
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ id: "1" });
    });
    expect(counts).toEqual({ sent: 1, runs: 2 });
    expect(sent[0].subject).toBe("donguri: 2 titles updated");
    expect(sent[0].text).toContain("2 catalog updates since ");
    expect(sent[0].text).toMatch(
      /\nUpdate failed .+ UTC: Wikidata cut its answer short\. Caught up .+\.\n/,
    );
    expect(sent[0].text).toContain("2 titles updated: 1 new, 1 changed. 2 removed.");
    expect(sent[0].text).toContain("1. Brand New (Anime): new");
    expect(sent[0].text).toContain("2. New Title (Movie): title, genres");
    expect(sent[0].text).toContain("Site up, version abc1234.");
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
