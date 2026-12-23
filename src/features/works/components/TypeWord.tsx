import { WORK_TYPES } from "~/db/words";
import { typeLabel, typePlural } from "~/features/works/works.format";

/**
 * The design's kinds, from the app's media types: "tv" is the kind "tv", and an album
 * wears the color of music.
 */
const KIND: Record<string, string> = {
  movie: "movie",
  tv: "tv",
  anime: "anime",
  game: "game",
  book: "book",
  manga: "manga",
  comic: "comic",
  album: "music",
  podcast: "podcast",
};

/** The kind a media type is drawn as: `data-kind` on an element gives it the kind's color. */
export const kindOf = (type: string): string | undefined => KIND[type];

/** A title's kind as a word in the kind's color: "Movie", "TV", "Anime", "Book". Never a pill. */
export function TypeWord({ type }: { type: string }) {
  return (
    <span className="kind" data-kind={kindOf(type)}>
      {typeLabel(type)}
    </span>
  );
}

/** The first four are always shown; a later kind has a bar once the catalog holds one of it. */
const ALWAYS = 4;

/** How many titles of each kind, as bars: the longest is the largest count. */
export function TypeBars({ counts }: { counts: Record<string, number> }) {
  const rows = WORK_TYPES.filter((type, index) => index < ALWAYS || (counts[type] ?? 0) > 0);
  const max = Math.max(1, ...rows.map((type) => counts[type] ?? 0));
  return (
    <dl className="kinds">
      {rows.map((type) => {
        const count = counts[type] ?? 0;
        return (
          <div key={type} data-kind={kindOf(type)}>
            <dt>{typePlural(type)}</dt>
            <dd>
              <i style={{ width: `${((count / max) * 100).toFixed(0)}%` }} />
              <span>{count}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
