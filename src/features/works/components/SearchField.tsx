import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/Button";
import { getRandomWorkId } from "~/features/works/works.functions";
import { cn } from "~/lib/cn";
import { useHotkey } from "~/lib/hotkeys/use-hotkey";
import { SoundEngine } from "~/lib/sound";

/** How long after the last key the results follow the typing. */
const TYPING_PAUSE_MS = 350;

/**
 * The search field: in the top bar from 640 wide, and at the head of the search page under
 * that. On the search page the results follow the typing; anywhere else, Enter goes there.
 * "/" puts the keyboard in whichever one is on screen.
 */
export function SearchField({ className }: { className?: string }) {
  const navigate = useNavigate();
  const onSearch = useRouterState({ select: (s) => s.location.pathname === "/search" });
  const q = useRouterState({
    select: (s) => (onSearchPage(s.location.pathname) ? (s.location.search.q ?? "") : ""),
  });
  const [value, setValue] = useState(q);
  const [focused, setFocused] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);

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

  return (
    // biome-ignore lint/a11y/useSemanticElements: <search> is not in every browser this app supports
    <form
      role="search"
      className={cn("q", className)}
      onSubmit={(e) => {
        e.preventDefault();
        go(value);
        input.current?.blur();
      }}
    >
      <input
        ref={input}
        type="search"
        className="field"
        placeholder="Search 640k titles"
        aria-label="Search titles"
        value={value}
        onChange={(e) => {
          const text = e.target.value;
          setValue(text);
          if (text) SoundEngine.keystroke();
          clearTimeout(timer.current);
          if (onSearch) timer.current = setTimeout(() => go(text), TYPING_PAUSE_MS);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") e.currentTarget.blur();
        }}
      />
      <Button type="submit">Search</Button>
    </form>
  );
}

const onSearchPage = (pathname: string) => pathname === "/search";

/** Opens a title picked at random. */
export function useRandomTitle() {
  const navigate = useNavigate();
  return async () => {
    SoundEngine.dice();
    const id = await getRandomWorkId();
    if (id) navigate({ to: "/title/$wikidataId", params: { wikidataId: id } });
  };
}
