import { createServerFn } from "@tanstack/react-start";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { WORK_KINDS } from "~/db/schema";
import { STATUS_ORDER } from "~/db/words";
import { getAuthenticatedAgent } from "~/features/auth/auth.agent";
import { requireAuth } from "~/features/auth/auth.session";
import { alsoOnPds } from "~/features/entries/entries.also";
import { NOTE_MAX, ratingSchema, timesSchema } from "~/features/entries/entries.data";
import { deleteEntryRecords, syncEntriesWithPds } from "~/features/entries/entries.pds";
import { endWelcome } from "~/features/welcome/welcome.data";
import { m } from "~/paraglide/messages";
import { IMPORT_SOURCES, type Match } from "./import";
import {
  addedByImport,
  beginImport,
  type Imported,
  importTitles,
  lastImport,
  matchRows,
  undoImport,
} from "./import.data";
import { hasSteam, steamGames } from "./steam";

const count = z.optional(z.int().check(z.minimum(0), z.maximum(100_000)));
const rowSchema = z.object({
  title: z.string().check(z.maxLength(1000)),
  by: z.optional(z.string().check(z.maxLength(1000))),
  year: z.nullable(z.int()),
  kinds: z.array(z.enum(WORK_KINDS)).check(z.maxLength(8)),
  ids: z
    .array(
      z.object({
        source: z.string().check(z.maxLength(40)),
        value: z.string().check(z.maxLength(2000)),
      }),
    )
    .check(z.maxLength(12)),
  status: z.enum(STATUS_ORDER),
  rating: z.nullable(ratingSchema),
  times: timesSchema,
  watched: count,
  length: count,
  episodes: z.optional(
    z.record(
      z.string().check(z.regex(/^\d{1,3}$/)),
      z.record(
        z.string().check(z.regex(/^\d{1,4}$/)),
        z.string().check(z.regex(/^(\d{4}-\d{2}-\d{2})?$/)),
      ),
    ),
  ),
  isFavorite: z.optional(z.boolean()),
  note: z.optional(z.string()),
  minutesPlayed: z.optional(z.int().check(z.minimum(0), z.maximum(100_000_000))),
  lastOn: z.optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/))),
});
/** A little over what the page sends at once: rows of one title are never parted. */
const MOST_AT_ONCE = 1000;

/** Which titles of the catalog these rows of a file are. Nothing is kept. */
export const matchMyRows = createServerFn({ method: "POST" })
  .validator(z.object({ rows: z.array(rowSchema).check(z.maxLength(MOST_AT_ONCE)) }))
  .handler(async ({ data }): Promise<Match[]> => {
    await requireAuth();
    return matchRows(getDb(), data.rows);
  });

/** The import this person can still undo, and whether Steam can be asked for their games. */
export const getMyImport = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  return { last: await lastImport(getDb(), userId), steam: hasSteam() };
});

/** The games of a Steam profile. Nothing is kept. */
export const readSteam = createServerFn({ method: "POST" })
  .validator(z.object({ profile: z.string().check(z.maxLength(200)) }))
  .handler(async ({ data }) => {
    await requireAuth();
    return steamGames(data.profile);
  });

export const beginMyImport = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.enum(IMPORT_SOURCES) }))
  .handler(async ({ data }) => {
    const { userId } = await requireAuth();
    await beginImport(getDb(), userId, data.source);
    // Somebody who brings their catalog needs no help starting one.
    await endWelcome(getDb(), userId);
    return { ok: true };
  });

export const importMyRows = createServerFn({ method: "POST" })
  .validator(
    z.object({
      picks: z
        .array(
          z.object({
            id: z.string().check(z.regex(/^Q\d+$/)),
            season: z.nullable(z.int()),
            row: rowSchema,
          }),
        )
        .check(z.maxLength(MOST_AT_ONCE)),
      notes: z.boolean(),
    }),
  )
  .handler(async ({ data }): Promise<Imported> => {
    const { userId } = await requireAuth();
    const picks = data.picks.map((pick) => ({
      ...pick,
      row: { ...pick.row, note: pick.row.note?.slice(0, NOTE_MAX) },
    }));
    return importTitles(getDb(), userId, picks, { notes: data.notes });
  });

/** Send what was imported to the person's own repository; what does not fit goes at sign-ins. */
export const shareMyImport = createServerFn({ method: "POST" }).handler(async () => {
  const { userId, did } = await requireAuth();
  await alsoOnPds(did, async (d) => {
    await syncEntriesWithPds(await getAuthenticatedAgent(d), userId, d);
  });
  return { ok: true };
});

export const undoMyImport = createServerFn({ method: "POST" }).handler(
  async (): Promise<number> => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const added = await addedByImport(db, userId);
    if (did && added.length) {
      // The repository first: a record left there would bring its title back at the next sign-in.
      let reached = false;
      await alsoOnPds(did, async (d) => {
        await deleteEntryRecords(await getAuthenticatedAgent(d), d, added);
        reached = true;
      });
      if (!reached) throw new Error(m.your_account_did_not_answer());
    }
    return undoImport(db, userId);
  },
);
