/** The reader's day, from the request. Server-side only: call it inside a server function. */
import { getCookie } from "@tanstack/react-start/server";
import { getDb } from "~/db";
import { dayIn } from "./activity";
import { addActivity } from "./activity.data";
import { ZONE_COOKIE } from "./zone";

/** Today in the zone the browser named, so an evening does not count as tomorrow. */
export const readersToday = () => dayIn(getCookie(ZONE_COOKIE));

/** Counts a change the signed-in person just made. Not for what a sync writes. */
export const noteActivity = (userId: string) => addActivity(getDb(), userId, readersToday());
