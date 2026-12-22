import { Link } from "@tanstack/react-router";
import { memo } from "react";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { mediaTypeLabel } from "~/features/works/works.format";
import { cn } from "~/lib/cn";

/**
 * A title as a poster: the poster, its name on one line, then its kind and year, with one
 * figure at the far end when there is one (your rating). Lay several out in a `.wall`.
 */
export const PosterTile = memo(function PosterTile({
  wikidataId,
  title,
  type,
  year,
  genre,
  posterUrl,
  seen,
  picked,
  echo,
  end,
}: {
  wikidataId: string;
  title: string;
  /** The media type as shown: "movie", "tv_series", "anime", "game". */
  type: string;
  year: number | null;
  /** The title's first two genres as stored, with a space between. */
  genre?: string | null;
  posterUrl?: string | null;
  /** In your catalog: the name is in the seen color. */
  seen?: boolean;
  /** The tile the keyboard is on, or the one open beside the wall. */
  picked?: boolean;
  /** The same tile a second time, for the eye alone: a screen reader and Tab pass it by. */
  echo?: boolean;
  end?: React.ReactNode;
}) {
  return (
    <Link
      to="/title/$wikidataId"
      params={{ wikidataId }}
      preload="intent"
      className={cn("tile", seen && "seen", picked && "picked", echo && "echo")}
      {...(echo && { "aria-hidden": true, tabIndex: -1 })}
    >
      <span className="tile-poster">
        <CoverThumb
          title={title}
          mediaType={type}
          year={year}
          genre={genre}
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
