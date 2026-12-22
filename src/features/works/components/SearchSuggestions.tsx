import { getRouteApi, Link } from "@tanstack/react-router";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord } from "~/features/works/components/KindWord";
import { displayMediaType, genrePair } from "~/features/works/works.format";
import type { WorkView } from "~/features/works/works.view";
import { cn } from "~/lib/cn";
import { m } from "~/paraglide/messages";

const root = getRouteApi("__root__");

/**
 * The first few titles for what is typed in the search field, open under it, then the row that
 * goes to all of them. The field keeps the keyboard and says which row it is on (`active`).
 * Loaded when the field is first used, so the poster code stays out of every page's first load.
 */
export function SearchSuggestions({
  listId,
  titles,
  term,
  active,
  onActive,
  onPick,
}: {
  listId: string;
  titles: WorkView[];
  term: string;
  active: number;
  onActive: (row: number) => void;
  onPick: () => void;
}) {
  const { trackedIds } = root.useLoaderData();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a press on the list must not take the keyboard from the field, or the list would close under it
    <div className="sug" onMouseDown={(e) => e.preventDefault()}>
      {titles.length === 0 ? (
        <p className="meta m-0">{m.no_match({ q: term })}</p>
      ) : (
        <div id={listId} role="listbox" aria-label={m.titles()}>
          {titles.map((item, index) => {
            const type = displayMediaType(item.mediaType, item.animationOrigin);
            return (
              <Link
                key={item.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                to="/title/$wikidataId"
                params={{ wikidataId: item.wikidataId }}
                className={cn(index === active && "picked", trackedIds[item.wikidataId] && "seen")}
                onMouseMove={() => onActive(index)}
                onClick={onPick}
              >
                <span className="sug-poster">
                  <CoverThumb
                    title={item.title}
                    mediaType={type}
                    year={item.startYear}
                    genre={genrePair(item.genres)}
                    size={80}
                    posterUrl={item.posterUrl ?? undefined}
                  />
                </span>
                <span className="sug-title">{item.title}</span>
                <span className="sug-meta">
                  <KindWord type={type} />
                  {item.startYear && ` · ${item.startYear}`}
                </span>
              </Link>
            );
          })}
          <Link
            id={`${listId}-${titles.length}`}
            role="option"
            aria-selected={active === titles.length}
            tabIndex={-1}
            to="/search"
            search={{ q: term }}
            className={cn("sug-all", active === titles.length && "picked")}
            onMouseMove={() => onActive(titles.length)}
            onClick={onPick}
          >
            {m.see_all_results()}
          </Link>
        </div>
      )}
    </div>
  );
}
