import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { users } from "~/db/schema";
import { requireAuth } from "~/features/auth/auth.session";
import { requireFeature } from "~/features/plus/plus.access";
import type { SharedCard, SharedYear } from "./share";
import {
  sharedCard,
  sharedYear,
  startSharing,
  startSharingYear,
  stopSharing,
  stopSharingYear,
} from "./share.data";

/** Who the signed-in person is, for the head of their profile. The figures come from their catalog. */
export type ProfileData = {
  handle: string;
  authMethod: string;
  /** The year they joined, or null for an account older than the record of it. */
  since: number | null;
  /** The name in the address of their shared card, or null while they share none. */
  shareName: string | null;
  /** The years in review they share under that name. */
  sharedYears: number[];
};

export const getProfileData = createServerFn({ method: "GET" }).handler(
  async (): Promise<ProfileData> => {
    const auth = await requireAuth();
    const [user] = await getDb()
      .select({
        handle: users.handle,
        authMethod: users.authMethod,
        since: sql<number | null>`extract(year from ${users.createdAt})::int`,
        shareName: users.shareName,
        sharedYears: users.sharedYears,
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1);
    return {
      handle: user?.handle ?? auth.handle,
      authMethod: user?.authMethod ?? auth.authMethod,
      since: user?.since ?? null,
      shareName: user?.shareName ?? null,
      sharedYears: user?.sharedYears ?? [],
    };
  },
);

/** Shares the signed-in person's card, or takes it down. Answers the name in its address. */
export const setSharing = createServerFn({ method: "POST" })
  .validator(z.boolean())
  .handler(async ({ data: shared }): Promise<string | null> => {
    const auth = await requireAuth();
    if (shared) return startSharing(getDb(), auth.userId);
    await stopSharing(getDb(), auth.userId);
    return null;
  });

const aYear = z.int().check(z.gte(1900), z.lte(2200));

/**
 * Shares a year in review of the signed-in person, or takes it down. Sharing one needs the
 * feature; taking one down never does. Answers the name in its address.
 */
export const setYearSharing = createServerFn({ method: "POST" })
  .validator(z.object({ year: aYear, shared: z.boolean() }))
  .handler(async ({ data: { year, shared } }): Promise<string | null> => {
    if (shared) {
      const { userId } = await requireFeature("year");
      return startSharingYear(getDb(), userId, year);
    }
    const { userId } = await requireAuth();
    await stopSharingYear(getDb(), userId, year);
    return null;
  });

/** A shared year, for anyone with its address. Null when its owner does not share it. */
export const getSharedYear = createServerFn({ method: "GET" })
  .validator(z.object({ name: z.string().check(z.maxLength(64)), year: aYear }))
  .handler(
    ({ data: { name, year } }): Promise<SharedYear | null> => sharedYear(getDb(), name, year),
  );

/** A shared card, for anyone with its address. Null when nobody shares under that name. */
export const getSharedCard = createServerFn({ method: "GET" })
  .validator(z.string().check(z.maxLength(64)))
  .handler(({ data: name }): Promise<SharedCard | null> => sharedCard(getDb(), name));
