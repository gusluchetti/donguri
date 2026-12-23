/** An entry for the tests: The Godfather, seen twice. */
import type { Entry } from "~/db/schema";

export const at = (iso: string) => new Date(iso);
export const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "01",
  userId: "u",
  wikidataId: "Q47703",
  status: "complete",
  marks: [],
  rating: 90,
  isFavorite: true,
  times: [{ done: true }, { done: true, finishedOn: "2024-03-02", rating: 90 }],
  note: null,
  noteSpoilers: false,
  notePublic: false,
  episodeProgress: null,
  seen: null,
  completedAt: at("2024-03-02T20:00:00Z"),
  syncedAt: null,
  createdAt: at("2024-03-01T10:00:00Z"),
  loggedAt: at("2024-03-02T20:00:00Z"),
  minutesPlayed: null,
  updatedAt: at("2024-03-02T20:00:00Z"),
  ...over,
});
