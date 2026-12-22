import { createServerFn } from "@tanstack/react-start";
import { getDb } from "~/db";
import { requireAuth } from "~/features/auth/auth.session";
import { streakOf } from "./activity";
import { activeDays } from "./activity.data";
import { readersToday } from "./activity.session";

/** The streak alone: the days themselves are part of the stats. */
export const getMyActivity = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  const days = await activeDays(getDb(), userId);
  return {
    streak: streakOf(
      days.map(([day]) => day),
      readersToday(),
    ),
  };
});
