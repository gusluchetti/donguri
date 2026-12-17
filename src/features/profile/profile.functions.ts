import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import * as z from "zod/mini";
import { getDb } from "~/db";
import { users } from "~/db/schema";
import { requireAuth } from "~/features/auth/auth.session";
import type { SharedCard } from "./share";
import { sharedCard, startSharing, stopSharing } from "./share.data";

/** Who the signed-in person is, for the head of their profile. The figures come from their catalog. */
export type ProfileData = {
  handle: string;
  authMethod: string;
  /** The year they joined, or null for an account older than the record of it. */
  since: number | null;
  /** The name in the address of their shared card, or null while they share none. */
  shareName: string | null;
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
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1);
    return {
      handle: user?.handle ?? auth.handle,
      authMethod: user?.authMethod ?? auth.authMethod,
      since: user?.since ?? null,
      shareName: user?.shareName ?? null,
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

/** A shared card, for anyone with its address. Null when nobody shares under that name. */
export const getSharedCard = createServerFn({ method: "GET" })
  .validator(z.string().check(z.maxLength(64)))
  .handler(({ data: name }): Promise<SharedCard | null> => sharedCard(getDb(), name));
