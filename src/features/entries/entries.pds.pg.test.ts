import type { Agent } from "@atproto/api";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, users } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry } from "./entries.data";
import { COLLECTION, type EntryRecord, syncEntriesWithPds } from "./entries.pds";

const db = getDb();
const DID = "did:plc:sync-test";
let userId: string;

beforeAll(async () => {
  userId = (
    await signInWithIdentity(db, {
      provider: "atproto",
      subject: `${DID}-${crypto.randomUUID()}`,
      handle: "sync.test",
    })
  ).userId;
});

// Each test is one person's whole repository, so each starts from an empty catalog.
beforeEach(async () => {
  await db.delete(entries).where(eq(entries.userId, userId));
});

afterAll(async () => {
  await db.delete(users).where(eq(users.id, userId));
});

/** A person's repository, behind the calls the sync uses. `written` is what the sync put there. */
function repository(records: Record<string, EntryRecord>) {
  const written: Record<string, EntryRecord> = {};
  const repo = {
    listRecords: async () => ({
      data: {
        records: Object.entries(records).map(([rkey, value]) => ({
          uri: `at://${DID}/${COLLECTION}/${rkey}`,
          value,
        })),
      },
    }),
    putRecord: async ({ rkey, record }: { rkey: string; record: EntryRecord }) => {
      written[rkey] = record;
    },
  };
  return { agent: { com: { atproto: { repo } } } as unknown as Agent, written };
}

describe("syncEntriesWithPds", () => {
  it("brings an entry back with the moments its record carries", async () => {
    const title = "Q990000000011";
    const { agent, written } = repository({
      [title]: {
        $type: COLLECTION,
        mediaRef: title,
        status: "done",
        rating: 90,
        createdAt: "2019-05-01T10:00:00.000Z",
        completedAt: "2019-05-03T21:00:00.000Z",
        updatedAt: "2024-01-10T08:00:00.000Z",
      },
    });

    expect(await syncEntriesWithPds(agent, userId, DID)).toMatchObject({ pulled: 1, renamed: 0 });
    const [entry] = await db.select().from(entries).where(eq(entries.wikidataId, title));
    expect(entry).toMatchObject({
      status: "done",
      rating: 90,
      createdAt: new Date("2019-05-01T10:00:00Z"),
      completedAt: new Date("2019-05-03T21:00:00Z"),
      updatedAt: new Date("2024-01-10T08:00:00Z"),
    });
    expect(entry.syncedAt).not.toBeNull();
    // Already under today's names: nothing is written back.
    expect(written).toEqual({});
  });

  it("writes a record under old names back under today's, once, and changes nothing else", async () => {
    const pulledTitle = "Q990000000012";
    const heldTitle = "Q990000000013";
    const changed = new Date("2024-06-01T12:00:00Z");
    const held = await saveEntry(
      db,
      userId,
      { wikidataId: heldTitle, status: "done", tags: ["finished", "mastered"], rating: 70 },
      changed,
    );
    await db.update(entries).set({ syncedAt: new Date() }).where(eq(entries.id, held.id));
    const old = (mediaRef: string, status: string): EntryRecord => ({
      $type: COLLECTION,
      mediaRef,
      status,
      rating: 70,
      mediaType: "game",
      fromAnotherApp: "kept",
      createdAt: "2023-01-01T00:00:00.000Z",
      updatedAt: changed.toISOString(),
    });
    const records = {
      [pulledTitle]: old(pulledTitle, "completed"),
      [heldTitle]: old(heldTitle, "mastered"),
    };
    const { agent, written } = repository(records);

    expect(await syncEntriesWithPds(agent, userId, DID)).toMatchObject({
      pulled: 1,
      renamed: 1,
      pushed: 0,
      removed: 0,
    });
    expect(written[pulledTitle]).toMatchObject({
      status: "done",
      tags: ["finished"],
      rating: 70,
      fromAnotherApp: "kept",
      createdAt: "2023-01-01T00:00:00.000Z",
      updatedAt: changed.toISOString(),
    });
    expect(written[heldTitle]).toMatchObject({
      status: "done",
      tags: ["finished", "mastered"],
      fromAnotherApp: "kept",
      updatedAt: changed.toISOString(),
    });

    // The next sign-in finds today's names and writes nothing.
    const next = repository(written);
    expect(await syncEntriesWithPds(next.agent, userId, DID)).toMatchObject({
      pulled: 0,
      renamed: 0,
      pushed: 0,
      removed: 0,
    });
    expect(next.written).toEqual({});
  });
});
