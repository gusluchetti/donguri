import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { CoverThumb } from "~/features/works/components/CoverThumb";
import { KindWord } from "~/features/works/components/KindWord";
import { displayMediaType } from "~/features/works/works.format";
import { getRandomWorkId } from "~/features/works/works.functions";
import { workSuggestOptions } from "~/features/works/works.queries";
import { useSettled } from "~/hooks/use-settled";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";

const root = getRouteApi("__root__");

/** How long after the last key the results follow the typing. */
const TYPING_PAUSE_MS = 350;
/** The list under the field is five titles, so it asks sooner. */
const SUGGEST_PAUSE_MS = 120;

/**
 * The search field: in the top bar from 640 wide, and at the head of the search page under
 * that. On the search page the results follow the typing. Anywhere else the first few titles
 * open under the field, and Enter (or the list's last row) goes to the search page for all of
 * them. "/" puts the keyboard in whichever field is on screen.
 */
export function SearchField({ className }: { className?: string }) {
  const navigate = useNavigate();
  const onSearch = useRouterState({ select: (s) => s.location.pathname === "/search" });
  const q = useRouterState({
    select: (s) => (onSearchPage(s.location.pathname) ? (s.location.search.q ?? "") : ""),
  });
  const { trackedIds } = root.useLoaderData();
  const [value, setValue] = useState(q);
  const [focused, setFocused] = useState(false);
  /** The list is put away by Escape or by picking from it, until the next key. */
  const [open, setOpen] = useState(true);
  /** The row the arrow keys are on; -1 is the field itself. */
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const term = useSettled(value.trim(), SUGGEST_PAUSE_MS);
  const wanted = !onSearch && focused && open && value.trim().length >= 2;
  const { data } = useQuery({
    ...workSuggestOptions(term),
    enabled: wanted && term.length >= 2,
    placeholderData: keepPreviousData,
  });
  const titles = wanted && data ? data.items : null;
  /** The titles, then the row that goes to all results. Nothing to walk when none matches. */
  const rows = titles?.length ? titles.length + 1 : 0;

  // The address changed from outside (back, forward, a link): show its query, never over typing.
  useEffect(() => {
    if (!focused && !timer.current) setValue(q);
  }, [q, focused]);
  useEffect(() => () => clearTimeout(timer.current), []);

  useHotkey("/", () => {
    if (input.current?.offsetParent) input.current.focus();
  });

  const go = (text: string) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    navigate({
      to: "/search",
      // Typing on the search page keeps its kind and view, and does not pile up history.
      search: (prev) => ({
        type: onSearch ? prev.type : undefined,
        view: onSearch && prev.view === "posters" ? prev.view : undefined,
        q: text || undefined,
      }),
      replace: onSearch,
    });
  };
  const leave = () => {
    setOpen(false);
    setActive(-1);
    input.current?.blur();
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: <search> is not in every browser this app supports
    <form
      role="search"
      className={cn("q", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const picked = titles?.[active];
        if (picked)
          navigate({ to: "/title/$wikidataId", params: { wikidataId: picked.wikidataId } });
        else go(value);
        leave();
      }}
    >
      <input
        ref={input}
        type="search"
        className="field"
        placeholder="Search 640k titles"
        aria-label="Search titles"
        value={value}
        // Off the search page the field opens a list: say so to a screen reader.
        {...(!onSearch && {
          role: "combobox",
          "aria-expanded": rows > 0,
          "aria-controls": listId,
          "aria-autocomplete": "list" as const,
          "aria-activedescendant": rows > 0 && active >= 0 ? `${listId}-${active}` : undefined,
        })}
        onChange={(e) => {
          const text = e.target.value;
          setValue(text);
          setOpen(true);
          setActive(-1);
          clearTimeout(timer.current);
          if (onSearch) timer.current = setTimeout(() => go(text), TYPING_PAUSE_MS);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            // The first Escape puts the list away; the next leaves the field.
            if (titles) setOpen(false);
            else e.currentTarget.blur();
          } else if (rows > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            // From the last row, one more step is the field again.
            setActive((at) => ((at + 1 + step + rows + 1) % (rows + 1)) - 1);
          }
        }}
      />
      <Button type="submit">Search</Button>
      {titles && (
        // biome-ignore lint/a11y/noStaticElementInteractions: a press on the list must not take the keyboard from the field, or the list would close under it
        <div className="sug" onMouseDown={(e) => e.preventDefault()}>
          {titles.length === 0 ? (
            <p className="meta m-0">No title matches "{value.trim()}".</p>
          ) : (
            <div id={listId} role="listbox" aria-label="Titles">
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
                    className={cn(
                      index === active && "picked",
                      trackedIds[item.wikidataId] && "seen",
                    )}
                    onMouseMove={() => setActive(index)}
                    onClick={leave}
                  >
                    <span className="sug-poster">
                      <CoverThumb
                        title={item.title}
                        mediaType={type}
                        year={item.startYear}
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
                search={{ q: value.trim() }}
                className={cn("sug-all", active === titles.length && "picked")}
                onMouseMove={() => setActive(titles.length)}
                onClick={leave}
              >
                See all results
              </Link>
            </div>
          )}
        </div>
      )}
      <span role="status" className="sr-only">
        {titles &&
          (titles.length === 0
            ? "No title matches"
            : `${titles.length} ${titles.length === 1 ? "title" : "titles"} listed`)}
      </span>
    </form>
  );
}

const onSearchPage = (pathname: string) => pathname === "/search";

/** Opens a title picked at random. */
export function useRandomTitle() {
  const navigate = useNavigate();
  return async () => {
    const id = await getRandomWorkId();
    if (id) navigate({ to: "/title/$wikidataId", params: { wikidataId: id } });
  };
}
