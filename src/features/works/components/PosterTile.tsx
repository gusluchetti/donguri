import { Link } from "@tanstack/react-router";
import { memo } from "react";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { mediaTypeLabel } from "~/features/works/works.format";
import { cn } from "~/lib/cn";
import { SoundEngine } from "~/lib/sound";

/**
 * A title as a poster: the poster, its name on one line, then its kind and year, with one
 * figure at the far end when there is one (your rating). Lay several out in a `.wall`.
 */
export const PosterTile = memo(function PosterTile({
  wikidataId,
  title,
  type,
  year,
  posterUrl,
  seen,
  end,
}: {
  wikidataId: string;
  title: string;
  /** The media type as shown: "movie", "tv_series", "anime", "game". */
  type: string;
  year: number | null;
  posterUrl?: string | null;
  /** In your catalog: the name is in the seen color. */
  seen?: boolean;
  end?: React.ReactNode;
}) {
  return (
    <Link
      to="/title/$wikidataId"
      params={{ wikidataId }}
      preload="intent"
      className={cn("tile", seen && "seen")}
      onClick={() => SoundEngine.navForward()}
    >
      <span className="tile-poster">
        <CoverThumb
          title={title}
          mediaType={type}
          year={year}
          size={80}
          posterUrl={posterUrl ?? undefined}
        />
      </span>
      <span className="tt">{title}</span>
      <span className="tk">
        <span>{[mediaTypeLabel(type), year].filter(Boolean).join(" · ")}</span>
        {end != null && <b>{end}</b>}
      </span>
    </Link>
  );
});
