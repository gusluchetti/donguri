import { Note } from "@phosphor-icons/react/dist/csr/Note";
import { Star } from "@phosphor-icons/react/dist/csr/Star";
import { Link } from "@tanstack/react-router";
import type { CatalogEntry } from "~/features/entries/entries.functions";
import type { News } from "~/features/entries/entries.news";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { PosterTile } from "~/features/works/components/PosterTile";
import { displayMediaType } from "~/features/works/works.format";
import { m } from "~/paraglide/messages";

/** The media type an entry's title is shown as: "movie", "tv_series", "anime", "game". */
export const entryType = (item: CatalogEntry) =>
  displayMediaType(item.mediaType ?? "", item.animationOrigin);
export const entryTitle = (item: CatalogEntry) => item.workTitle ?? item.workWikidataId;
export const entryLink = (item: CatalogEntry) =>
  ({ to: "/title/$wikidataId", params: { wikidataId: item.workWikidataId } }) as const;

/** Beside a title that has something new since you last opened its page. */
export function NewMark({ news }: { news: News }) {
  return (
    <b className="new" title={m[`new_${news}`]()}>
      {m.new()}
    </b>
  );
}

/**
 * One of your titles in a table cell: a small poster, its name in the seen color, a star when it
 * is a favorite, and its note: under a favorite as text, on any other as a mark.
 */
export function EntryTitleCell({ item }: { item: CatalogEntry }) {
  return (
    <span className="tc">
      <CoverThumb
        title={entryTitle(item)}
        mediaType={entryType(item)}
        year={item.startYear}
        genre={item.genre}
        size={16}
        posterUrl={item.posterUrl ?? undefined}
      />
      <span className="min-w-0">
        <Link {...entryLink(item)} className="seen">
          {entryTitle(item)}
        </Link>
        {item.news && <NewMark news={item.news} />}
        {item.isFavorite && (
          <Star size={12} className="ml-1 inline-block text-ink-3" aria-label={m.favorite()} />
        )}
        {item.note && !item.isFavorite && (
          <span title={item.note}>
            <Note size={12} className="ml-1 inline-block text-ink-3" aria-label={m.has_a_note()} />
          </span>
        )}
        {item.note && item.isFavorite && (
          <span className="meta block truncate max-w-[36ch]" title={item.note}>
            {item.note}
          </span>
        )}
      </span>
    </span>
  );
}

/** Your titles as posters, each with what is new and its rating at the end of its line. */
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
          genre={item.genre}
          posterUrl={item.posterUrl}
          seen
          end={
            <>
              {item.news && <NewMark news={item.news} />} {item.rating}
            </>
          }
        />
      ))}
    </div>
  );
}
