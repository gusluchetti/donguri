import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { users } from "~/db/schema";
import { requireAuth } from "~/features/auth/auth.session";

/** Who the signed-in person is, for the head of their profile. The figures come from their catalog. */
export type ProfileData = {
  handle: string;
  authMethod: string;
  /** The year they joined, or null for an account older than the record of it. */
  since: number | null;
};

export const getProfileData = createServerFn({ method: "GET" }).handler(
  async (): Promise<ProfileData> => {
    const auth = await requireAuth();
    const [user] = await getDb()
      .select({
        handle: users.handle,
        authMethod: users.authMethod,
        since: sql<number | null>`extract(year from ${users.createdAt})::int`,
      })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1);
    return {
      handle: user?.handle ?? auth.handle,
      authMethod: user?.authMethod ?? auth.authMethod,
      since: user?.since ?? null,
    };
  },
);
