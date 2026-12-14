import { mediaTypeLabel } from "~/features/works/works.format";

/** The design's four kinds, from the app's media types ("tv_series" is the kind "tv"). */
const KIND: Record<string, string> = {
  movie: "movie",
  tv_series: "tv",
  anime: "anime",
  game: "game",
};

/** The kind a media type is drawn as: `data-kind` on an element gives it the kind's color. */
export const kindOf = (type: string): string | undefined => KIND[type];

/** A title's kind as a word in the kind's color: "Movie", "TV", "Anime", "Game". Never a pill. */
export function KindWord({ type }: { type: string }) {
  return (
    <span className="kind" data-kind={kindOf(type)}>
      {mediaTypeLabel(type)}
    </span>
  );
}

const ROWS = [
  ["movie", "Movies"],
  ["tv_series", "TV"],
  ["anime", "Anime"],
  ["game", "Games"],
] as const;

/** How many titles of each kind, as four bars: the longest is the largest count. */
export function KindBars({ counts }: { counts: Record<string, number> }) {
  const max = Math.max(1, ...ROWS.map(([type]) => counts[type] ?? 0));
  return (
    <dl className="kinds">
      {ROWS.map(([type, label]) => {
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
