/**
 * MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API), for albums: the names and lengths
 * of their tracks, from the album's earliest official release. Read when somebody first opens
 * the album's page and kept for good.
 *
 * Its terms (read 2026-12-22): this part of its data is CC0. Genres, tags and ratings there are
 * for non-commercial use only, and are never read. One request a second, no key. Its cover
 * pictures belong to the labels, and are never read either.
 *
 * Everything of MusicBrainz's is here and in the `album_tracks` table. Taking it out is in
 * docs/outside-services.md.
 */
import { and, eq } from "drizzle-orm";
import { getDb } from "~/db";
import { albumTracks, type Track, workExternalIds, works } from "~/db/schema";
import { USER_AGENT } from "./api";

const API = "https://musicbrainz.org/ws/2/";
const SPACING_MS = 1100;
/** With this many albums waiting, the next one is left for another visit. */
const MOST_WAITING = 5;
/** An album with no tracks found is looked up again after this long. */
const RETRY_MS = 30 * 24 * 60 * 60 * 1000;

interface Release {
  id: string;
  date?: string;
  media?: { "track-count": number }[];
}
interface ReleaseTracks {
  media?: {
    position?: number;
    tracks?: { title: string; length: number | null }[];
  }[];
}

/** The earliest release. "1967" may be any day of that year, so a full date goes before it. */
export function earliest(releases: readonly Release[]): Release | undefined {
  const day = ({ date }: Release) => (date ? date.padEnd(10, "-99") : "9999");
  return releases
    .filter(({ media }) => media?.some((disc) => disc["track-count"] > 0))
    .sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : a.id < b.id ? -1 : 1))[0];
}

export const tracksFrom = ({ media }: ReleaseTracks): Track[] =>
  (media ?? []).flatMap(({ position, tracks }, at) =>
    (tracks ?? []).map(({ title, length }) => ({
      disc: position ?? at + 1,
      title,
      seconds: length ? Math.round(length / 1000) : null,
    })),
  );

let waiting = 0;
let line: Promise<unknown> = Promise.resolve();

/** One request, a second after the one before it, whoever asks. */
function ask<T>(path: string): Promise<T> {
  const turn = line.then(async () => {
    const response = await fetch(`${API}${path}&fmt=json`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`MusicBrainz answered ${response.status}`);
    return (await response.json()) as T;
  });
  line = turn
    .catch(() => null)
    .then(() => new Promise((resolve) => setTimeout(resolve, SPACING_MS)));
  return turn;
}

async function readTracks(releaseGroup: string): Promise<Track[]> {
  const { releases } = await ask<{ releases: Release[] }>(
    `release?release-group=${releaseGroup}&status=official&inc=media&limit=100`,
  );
  const first = earliest(releases);
  return first ? tracksFrom(await ask<ReleaseTracks>(`release/${first.id}?inc=recordings`)) : [];
}

const reading = new Map<string, Promise<Track[]>>();

/** An album's tracks: the ones kept, or read now. Empty where there are none to be had. */
export async function tracksOf(wikidataId: string): Promise<Track[]> {
  const db = getDb();
  const [stored] = await db
    .select()
    .from(albumTracks)
    .where(eq(albumTracks.workWikidataId, wikidataId));
  if (stored && (stored.tracks.length || Date.now() - stored.readAt.getTime() < RETRY_MS)) {
    return stored.tracks;
  }
  const under = reading.get(wikidataId);
  if (under) return under;
  const [album] = await db
    .select({ releaseGroup: workExternalIds.value })
    .from(workExternalIds)
    .innerJoin(works, eq(works.id, workExternalIds.workId))
    .where(
      and(
        eq(works.wikidataId, wikidataId),
        eq(works.kind, "album"),
        eq(workExternalIds.source, "musicbrainz"),
      ),
    )
    .limit(1);
  if (!album || !/^[0-9a-f-]{36}$/.test(album.releaseGroup) || waiting >= MOST_WAITING) return [];
  waiting++;
  const read = readTracks(album.releaseGroup)
    .then(async (tracks) => {
      const row = { tracks, readAt: new Date() };
      await db
        .insert(albumTracks)
        .values({ workWikidataId: wikidataId, ...row })
        .onConflictDoUpdate({ target: albumTracks.workWikidataId, set: row });
      return tracks;
    })
    // Busy or away: nothing is written down, and the next visit asks again.
    .catch(() => [])
    .finally(() => {
      waiting--;
      reading.delete(wikidataId);
    });
  reading.set(wikidataId, read);
  return read;
}
