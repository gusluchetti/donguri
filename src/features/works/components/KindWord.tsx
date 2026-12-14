import { mediaTypeLabel } from "~/features/works/works.format";

/** The design's four kinds, from the app's media types ("tv_series" is the kind "tv"). */
const KIND: Record<string, string> = {
  movie: "movie",
  tv_series: "tv",
  anime: "anime",
  game: "game",
};

/** A title's kind as a word in the kind's color: "Movie", "TV", "Anime", "Game". Never a pill. */
export function KindWord({ type }: { type: string }) {
  return (
    <span className="kind" data-kind={KIND[type]}>
      {mediaTypeLabel(type)}
    </span>
  );
}
