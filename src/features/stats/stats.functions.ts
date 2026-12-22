import { createServerFn } from "@tanstack/react-start";
import { getDb } from "~/db";
import { activeDays } from "~/features/activity/activity.data";
import { readersToday } from "~/features/activity/activity.session";
import { catalogOf } from "~/features/entries/entries.catalog";
import { requireFeature } from "~/features/plus/plus.access";
import { statsOf, yearsOf } from "./stats";

export const getMyStats = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireFeature("stats");
  const db = getDb();
  const [entries, days] = await Promise.all([
    catalogOf(db, userId, { news: false, seasons: false }),
    activeDays(db, userId),
  ]);
  return statsOf(entries, days, readersToday());
});

export const getMyYears = createServerFn({ method: "GET" }).handler(async () => {
  const { userId } = await requireFeature("year");
  const db = getDb();
  const [entries, days] = await Promise.all([
    catalogOf(db, userId, { seasons: false }),
    activeDays(db, userId),
  ]);
  return yearsOf(entries, days, readersToday());
});
