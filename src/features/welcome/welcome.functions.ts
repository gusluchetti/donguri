/** The welcome a person sees once, after their first sign-in: see routes/_authenticated/welcome.tsx. */
import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { users } from "~/db/schema";
import { WORK_TYPES } from "~/db/words";
import { noteActivity } from "~/features/activity/activity.session";
import { getAuthenticatedAgent } from "~/features/auth/auth.agent";
import { requireAuth } from "~/features/auth/auth.session";
import { alsoOnPds } from "~/features/entries/entries.also";
import { saveEntry, trackedStatuses, workFor } from "~/features/entries/entries.data";
import { pushEntry } from "~/features/entries/entries.pds";
import { listWorkRows } from "~/features/works/works.data";
import { withPosters } from "~/features/works/works.pictures";
import { toWorkView } from "~/features/works/works.view";
import { inTurn, MOST_PICKS, OFFERED } from "./welcome";

/**
 * The best-known titles of the given kinds, one of each kind in turn, leaving out what is
 * already in the person's catalog. `round` moves on to the next best known ("Show other titles").
 * With no kinds, the best known of every kind together.
 */
export const getWelcomeTitles = createServerFn({ method: "GET" })
  .validator(
    z.object({
      kinds: z.array(z.enum(WORK_TYPES)).check(z.maxLength(WORK_TYPES.length)),
      round: z._default(z.int().check(z.minimum(0), z.maximum(20)), 0),
    }),
  )
  .handler(async ({ data }) => {
    const { userId } = await requireAuth();
    const tracked = await trackedStatuses(getDb(), userId);
    const filters = data.kinds.length ? data.kinds.map((type) => ({ type })) : [{}];
    // A few more than a share each, so titles already in the catalog can be left out.
    const each = Math.ceil(OFFERED / filters.length) + 4;
    const lists = await Promise.all(
      filters.map(async (filter) => {
        const page = await listWorkRows(filter, { limit: each, offset: data.round * each });
        return page.items
          .map((work) => toWorkView(work))
          .filter((work) => !(work.wikidataId in tracked));
      }),
    );
    return withPosters(inTurn(lists, OFFERED));
  });

/**
 * The end of the welcome, by finishing or by skipping: each pick goes into the catalog as done
 * and finished, and the welcome is not shown again.
 */
export const finishWelcome = createServerFn({ method: "POST" })
  .validator(
    z.object({
      picks: z.array(z.string().check(z.regex(/^Q\d+$/))).check(z.maxLength(MOST_PICKS)),
    }),
  )
  .handler(async ({ data }) => {
    const { userId, did } = await requireAuth();
    const db = getDb();
    const tracked = await trackedStatuses(db, userId);
    let added = 0;
    for (const wikidataId of new Set(data.picks)) {
      if (wikidataId in tracked || !(await workFor(db, wikidataId))) continue;
      const entry = await saveEntry(db, userId, {
        wikidataId,
        status: "done",
        marks: ["finished"],
      });
      await noteActivity(userId);
      await alsoOnPds(did, async (d) => pushEntry(await getAuthenticatedAgent(d), d, entry));
      added++;
    }
    await db.update(users).set({ welcomedAt: new Date() }).where(eq(users.id, userId));
    return { added };
  });
