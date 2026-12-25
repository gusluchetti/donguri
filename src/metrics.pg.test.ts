import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { recordRun } from "~/catalog/runs";
import { getDb } from "~/db";
import { importRuns, users, works } from "~/db/schema";
import { createSession, signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry } from "~/features/entries/entries.data";
import { productSamples } from "./metrics";

const STAGE = "metrics-test";
const WORK = "Q990000000091";
let userId: string | undefined;

afterAll(async () => {
  if (userId) await getDb().delete(users).where(eq(users.id, userId));
  await getDb().delete(works).where(eq(works.wikidataId, WORK));
  await getDb().delete(importRuns).where(eq(importRuns.stage, STAGE));
});

describe("productSamples", () => {
  it("counts a person who signed in and tracked something, and reports catalog runs", async () => {
    const value = async (name: string, labels: Record<string, string> = {}) =>
      (await productSamples()).find(
        (sample) =>
          sample.name === name &&
          Object.entries(labels).every(([key, v]) => sample.labels?.[key] === v),
      )?.value;
    const before = {
      accounts: (await value("donguri_accounts")) ?? 0,
      joined: (await value("donguri_new_accounts", { days: "1" })) ?? 0,
      active: (await value("donguri_active_users", { days: "1" })) ?? 0,
      tracking: (await value("donguri_tracking_users", { days: "7" })) ?? 0,
      entries: (await value("donguri_library_entries")) ?? 0,
    };

    const signedIn = await signInWithIdentity(getDb(), {
      provider: "github",
      subject: `metrics-test-${Date.now()}`,
      handle: "metrics-test",
    });
    userId = signedIn.userId;
    await createSession(getDb(), signedIn);
    await saveEntry(getDb(), userId, { wikidataId: "Q990000000090", status: "done" });
    const startedAt = new Date(Date.now() - 60_000);
    await recordRun({ stage: STAGE, startedAt, durationMs: 2500, ok: false, counts: {} });

    expect(await value("donguri_accounts")).toBe(before.accounts + 1);
    expect(await value("donguri_new_accounts", { days: "1" })).toBe(before.joined + 1);
    expect(await value("donguri_active_users", { days: "1" })).toBe(before.active + 1);
    expect(await value("donguri_tracking_users", { days: "7" })).toBe(before.tracking + 1);
    expect(await value("donguri_library_entries")).toBe(before.entries + 1);
    expect(await value("donguri_catalog_last_run_ok", { stage: STAGE })).toBe(0);
    expect(await value("donguri_catalog_last_run_duration_seconds", { stage: STAGE })).toBe(2.5);
    expect(await value("donguri_catalog_last_run_timestamp_seconds", { stage: STAGE })).toBe(
      Math.floor(startedAt.getTime() / 1000),
    );
    expect(
      await value("donguri_catalog_last_success_timestamp_seconds", { stage: STAGE }),
    ).toBeUndefined();
  });

  it("counts the catalog again after an import, and not each time it is asked", async () => {
    const podcasts = async () =>
      (await productSamples()).find(({ labels }) => labels?.kind === "podcast")?.value ?? 0;
    const before = await podcasts();
    await getDb()
      .insert(works)
      .values({ wikidataId: WORK, kind: "podcast", type: "podcast", title: "Metrics test" });
    expect(await podcasts()).toBe(before);
    await recordRun({ stage: STAGE, startedAt: new Date(), durationMs: 1, ok: true, counts: {} });
    expect(await podcasts()).toBe(before + 1);
  });
});
