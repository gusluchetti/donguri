import type { EntryStatus } from "~/db/words";

/** A catalog this big is under way, and is told nothing. */
export const STARTED = 20;

/**
 * What a new catalog is still missing: a rating, then something current. One thing at a time,
 * and nothing once it has both.
 */
export function nextStep<T extends { status: EntryStatus; rating: number | null }>(
  entries: readonly T[],
): { rate: T } | "current" | null {
  if (entries.length === 0 || entries.length >= STARTED) return null;
  const done = entries.find((entry) => entry.status === "done");
  if (done && entries.every((entry) => entry.rating === null)) return { rate: done };
  return entries.some((entry) => entry.status === "current") ? null : "current";
}
