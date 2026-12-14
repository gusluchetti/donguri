import { Star } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { PosterTile } from "~/features/works/components/PosterTile";
import { displayMediaType } from "~/features/works/works.format";
import { SoundEngine } from "~/lib/sound";

/** The media type an entry's title is shown as: "movie", "tv_series", "anime", "game". */
export const entryType = (item: CatalogEntry) =>
  displayMediaType(item.mediaType ?? "", item.animationOrigin);
export const entryTitle = (item: CatalogEntry) => item.workTitle ?? item.workWikidataId;
export const entryLink = (item: CatalogEntry) =>
  ({ to: "/title/$wikidataId", params: { wikidataId: item.workWikidataId } }) as const;

/**
 * One of your titles in a table cell: a small poster, its name in the seen color, and a star
 * when it is a favorite.
 */
export function EntryTitleCell({ item }: { item: CatalogEntry }) {
  return (
    <span className="tc">
      <CoverThumb
        title={entryTitle(item)}
        mediaType={entryType(item)}
        year={item.startYear}
        size={16}
        posterUrl={item.posterUrl ?? undefined}
      />
      <span className="min-w-0">
        <Link {...entryLink(item)} className="seen" onClick={() => SoundEngine.navForward()}>
          {entryTitle(item)}
        </Link>
        {item.isFavorite && (
          <Star size={12} className="ml-1 inline-block text-ink-3" aria-label="Favorite" />
        )}
      </span>
    </span>
  );
}

/** Your titles as posters, each with its rating at the end of its line. */
export function EntryWall({ items, className }: { items: CatalogEntry[]; className?: string }) {
  return (
    <div className={className}>
      {items.map((item) => (
        <PosterTile
          key={item.id}
          wikidataId={item.workWikidataId}
          title={entryTitle(item)}
          type={entryType(item)}
          year={item.startYear}
          posterUrl={item.posterUrl}
          seen
          end={item.rating}
        />
      ))}
    </div>
  );
}
