import type { Agent } from "@atproto/api";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { entries, users } from "~/db/schema";
import { signInWithIdentity } from "~/features/auth/auth.store";
import { saveEntry, saveNote } from "./entries.data";
import {
  COLLECTION,
  deleteEntryRecords,
  type EntryRecord,
  pushEntries,
  REVIEWS,
  syncEntriesWithPds,
  syncReviewsWithPds,
} from "./entries.pds";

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

type Write = { $type: string; collection: string; rkey: string; value: unknown };

/** A person's repository, behind the calls the sync uses. `written` is what the sync put there. */
function repository(records: Record<string, unknown>, collection = COLLECTION) {
  const written: Record<string, EntryRecord> = {};
  const removed: string[] = [];
  const batches: Write[][] = [];
  const repo = {
    listRecords: async (at: { collection: string }) => ({
      data: {
        records: Object.entries(at.collection === collection ? records : {}).map(
          ([rkey, value]) => ({ uri: `at://${DID}/${collection}/${rkey}`, value }),
        ),
      },
    }),
    getRecord: async ({ rkey }: { rkey: string }) => {
      if (!(rkey in records)) throw { error: "RecordNotFound" };
      return { data: { value: records[rkey] } };
    },
    putRecord: async ({ rkey, record }: { rkey: string; record: EntryRecord }) => {
      written[rkey] = record;
    },
    deleteRecord: async ({ rkey }: { rkey: string }) => {
      removed.push(rkey);
    },
    applyWrites: async ({ writes }: { writes: Write[] }) => {
      batches.push(writes);
      for (const write of writes) written[write.rkey] = write.value as EntryRecord;
    },
  };
  const agent = { com: { atproto: { repo } } } as unknown as Agent;
  return { agent, written, removed, batches };
}

describe("deleteEntryRecords", () => {
  it("takes out the records that are there, and asks for no other", async () => {
    const { agent, batches } = repository({ Q1: {}, Q2: {}, Q3: {} });
    // The host refuses a whole batch when one of its records does not exist.
    await deleteEntryRecords(agent, DID, ["Q1", "Q3", "Q9"]);
    expect(batches.map((writes) => writes.map((write) => [write.$type, write.rkey]))).toEqual([
      [
        ["com.atproto.repo.applyWrites#delete", "Q1"],
        ["com.atproto.repo.applyWrites#delete", "Q3"],
      ],
    ]);
  });
});

describe("syncEntriesWithPds", () => {
  it("brings an entry back with the moments its record carries", async () => {
    const title = "Q990000000011";
    const { agent, written } = repository({
      [title]: {
        $type: COLLECTION,
        mediaRef: title,
        status: "complete",
        rating: 90,
        createdAt: "2019-05-01T10:00:00.000Z",
        completedAt: "2019-05-03T21:00:00.000Z",
        updatedAt: "2024-01-10T08:00:00.000Z",
      },
    });

    expect(await syncEntriesWithPds(agent, userId, DID)).toMatchObject({ pulled: 1, pushed: 0 });
    const [entry] = await db.select().from(entries).where(eq(entries.wikidataId, title));
    expect(entry).toMatchObject({
      status: "complete",
      rating: 90,
      createdAt: new Date("2019-05-01T10:00:00Z"),
      completedAt: new Date("2019-05-03T21:00:00Z"),
      updatedAt: new Date("2024-01-10T08:00:00Z"),
    });
    expect(entry.syncedAt).not.toBeNull();
    // Already under today's names: nothing is written back.
    expect(written).toEqual({});
  });

  it("writes a record in an old shape back in today's, once, and changes nothing else", async () => {
    const pulledTitle = "Q990000000012";
    const heldTitle = "Q990000000013";
    const changed = new Date("2024-06-01T12:00:00Z");
    const held = await saveEntry(
      db,
      userId,
      { wikidataId: heldTitle, status: "complete", marks: ["story", "100%"], rating: 70 },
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
      pushed: 2,
      removed: 0,
    });
    expect(written[pulledTitle]).toMatchObject({
      status: "complete",
      marks: ["story"],
      rating: 70,
      fromAnotherApp: "kept",
      createdAt: "2023-01-01T00:00:00.000Z",
      updatedAt: changed.toISOString(),
    });
    expect(written[heldTitle]).toMatchObject({
      status: "complete",
      marks: ["story", "100%"],
      fromAnotherApp: "kept",
      updatedAt: changed.toISOString(),
    });

    // The next sign-in finds today's names and writes nothing.
    const next = repository(written);
    expect(await syncEntriesWithPds(next.agent, userId, DID)).toMatchObject({
      pulled: 0,
      pushed: 0,
      removed: 0,
    });
    expect(next.written).toEqual({});
  });

  it("sends many entries a hundred to a request, and leaves the rest for the next sign-in", async () => {
    const rows = Array.from({ length: 1500 }, (_, i) => ({
      userId,
      wikidataId: `Q99000001${String(i).padStart(4, "0")}`,
      status: "complete" as const,
      times: [{ done: true }],
    }));
    await db.insert(entries).values(rows);
    const first = repository({});
    // 4,000 points at 3 a new record.
    expect(await syncEntriesWithPds(first.agent, userId, DID)).toMatchObject({
      pushed: 1333,
      waiting: 167,
    });
    expect(first.batches.every((batch) => batch.length <= 100)).toBe(true);
    expect(new Set(first.batches.flat().map((w) => w.$type))).toEqual(
      new Set(["com.atproto.repo.applyWrites#create"]),
    );
    const next = repository(first.written);
    expect(await syncEntriesWithPds(next.agent, userId, DID)).toMatchObject({
      pushed: 167,
      waiting: 0,
      removed: 0,
    });
  });
});

describe("pushEntries", () => {
  it("keeps a request under what a PDS takes, and goes on past a record it refuses", async () => {
    const episodes = Object.fromEntries(
      Array.from({ length: 1000 }, (_, i) => [String(i + 1), "2024-01-01"]),
    );
    const list = await Promise.all(
      [31, 32, 33, 34].map(async (n) => ({
        entry: await saveEntry(db, userId, {
          wikidataId: `Q9900000000${n}`,
          status: "current",
          times: [{ done: false, episodes: { "1": episodes } }],
        }),
      })),
    );
    const { agent, batches } = repository({});
    expect(await pushEntries(agent, DID, list)).toBe(4);
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) expect(JSON.stringify(batch).length).toBeLessThan(150 * 1024);

    let calls = 0;
    const strict = {
      com: {
        atproto: {
          repo: {
            applyWrites: async () => {
              if (calls++ === 0) throw Object.assign(new Error("too large"), { status: 413 });
            },
          },
        },
      },
    } as unknown as Agent;
    expect(await pushEntries(strict, DID, list)).toBe(4 - batches[0].length);
  });
});

describe("syncReviewsWithPds", () => {
  const [published, hidden, dropped, unknown] = [21, 22, 23, 24].map((n) => `Q9900000000${n}`);
  const review = (mediaRef: string, text: string) => ({
    mediaRef,
    text,
    spoilers: false,
    createdAt: "2024-01-01T00:00:00.000Z",
  });

  it("puts up what is public, takes down what is not, and reads back what it never had", async () => {
    const note = async (id: string, text: string | null, isPublic: boolean) => {
      await saveEntry(db, userId, { wikidataId: id, status: "complete" });
      if (text !== null) {
        await saveNote(db, userId, id, { text, spoilers: false, isPublic });
      }
    };
    await note(published, "Loved it", true);
    await note(hidden, "Only for me", false);
    // Removed here while the PDS was out of reach: the review there must not bring it back.
    await note(dropped, "Regret", true);
    await saveNote(db, userId, dropped, { text: "", spoilers: false, isPublic: false });
    await note(unknown, null, false);

    const { agent, written, removed } = repository(
      {
        [hidden]: review(hidden, "Only for me"),
        [dropped]: review(dropped, "Regret"),
        [unknown]: review(unknown, "From my last account"),
      },
      REVIEWS,
    );
    expect(await syncReviewsWithPds(agent, userId, DID)).toEqual({
      pushed: 1,
      removed: 2,
      pulled: 1,
    });
    expect(written[published]).toMatchObject({ $type: REVIEWS, text: "Loved it", spoilers: false });
    expect(Object.keys(written)).toEqual([published]);
    expect(removed.sort()).toEqual([hidden, dropped].sort());
    const [back] = await db.select().from(entries).where(eq(entries.wikidataId, unknown));
    expect(back).toMatchObject({ note: "From my last account", notePublic: true });
  });

  it("writes a review with the old word for its type back in today's, once", async () => {
    await saveEntry(db, userId, { wikidataId: published, status: "complete" });
    await saveNote(db, userId, published, { text: "Loved it", spoilers: false, isPublic: true });
    const old = { ...review(published, "Loved it"), mediaType: "movie", fromAnotherApp: "kept" };
    const { agent, written } = repository({ [published]: old }, REVIEWS);
    expect(await syncReviewsWithPds(agent, userId, DID)).toMatchObject({ pushed: 1 });
    expect(written[published]).toMatchObject({
      text: "Loved it",
      fromAnotherApp: "kept",
      createdAt: "2024-01-01T00:00:00.000Z",
    });
    expect(written[published]).not.toHaveProperty("mediaType");

    const next = repository(written, REVIEWS);
    expect(await syncReviewsWithPds(next.agent, userId, DID)).toMatchObject({ pushed: 0 });
    expect(next.written).toEqual({});
  });
});
