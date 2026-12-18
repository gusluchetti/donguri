import { mediaTypeLabel } from "~/features/works/works.format";

/**
 * The design's kinds, from the app's media types: "tv_series" is the kind "tv", and an album
 * wears the color of music.
 */
const KIND: Record<string, string> = {
  movie: "movie",
  tv_series: "tv",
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
export function KindWord({ type }: { type: string }) {
  return (
    <span className="kind" data-kind={kindOf(type)}>
      {mediaTypeLabel(type)}
    </span>
  );
}

/** The first four are always shown; a later kind has a bar once the catalog holds one of it. */
const ROWS = [
  ["movie", "Movies"],
  ["tv_series", "TV"],
  ["anime", "Anime"],
  ["game", "Games"],
  ["book", "Books"],
  ["manga", "Manga"],
  ["comic", "Comics"],
  ["album", "Albums"],
  ["podcast", "Podcasts"],
] as const;
const ALWAYS = 4;

/** How many titles of each kind, as bars: the longest is the largest count. */
export function KindBars({ counts }: { counts: Record<string, number> }) {
  const rows = ROWS.filter(([type], index) => index < ALWAYS || (counts[type] ?? 0) > 0);
  const max = Math.max(1, ...rows.map(([type]) => counts[type] ?? 0));
  return (
    <dl className="kinds">
      {rows.map(([type, label]) => {
        const count = counts[type] ?? 0;
        return (
          <div key={type} data-kind={kindOf(type)}>
            <dt>{label}</dt>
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
