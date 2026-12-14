import { useLayoutEffect, useState } from "react";

/**
 * Whether a media query matches. False on the server and for the first paint, so it is for
 * what may arrive a moment later (a side panel, how far apart rows are), never for layout:
 * layout that depends on width belongs in CSS.
 */
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useLayoutEffect(() => {
    const media = window.matchMedia(query);
    const read = () => setMatches(media.matches);
    read();
    media.addEventListener("change", read);
    return () => media.removeEventListener("change", read);
  }, [query]);
  return matches;
}
