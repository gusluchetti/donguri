/**
 * Album covers come from the Cover Art Archive, which MusicBrainz and the Internet Archive run:
 * free, no key, and addressed by the release group id Wikidata already gives each album. The
 * browser asks for the picture itself; an album with none answers 404 and keeps its drawn poster.
 */

const RELEASE_GROUP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The front cover of an album, 250px wide; `resolvePoster` asks for the larger one. */
export function albumCoverUrl(releaseGroup: string | null | undefined): string | null {
  const id = releaseGroup?.trim().toLowerCase();
  return id && RELEASE_GROUP.test(id)
    ? `https://coverartarchive.org/release-group/${id}/front-250`
    : null;
}
