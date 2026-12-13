/**
 * Addresses this site used to have, and where each leads now. Title pages were at `/media/Q1`
 * and then `/catalog/Q1`; the search page was `/catalog`. Old links and bookmarks are sent on
 * for good.
 */
export function movedTo(pathname: string): string | null {
  const title = /^\/(?:media|catalog)\/(.+)$/.exec(pathname);
  if (title) return `/title/${title[1]}`;
  return pathname === "/catalog" || pathname === "/catalog/" ? "/search" : null;
}
