import { createServerFn } from "@tanstack/react-start";
import { getDb } from "~/db";
import { requireAuth } from "~/features/auth/auth.session";
import { streakOf } from "./activity";
import { activeDays } from "./activity.data";
import { readersToday } from "./activity.session";

export const getMyActivity = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireAuth();
  const days = await activeDays(getDb(), userId);
  const today = readersToday();
  return {
    today,
    days,
    streak: streakOf(
      days.map(([day]) => day),
      today,
    ),
  };
});
