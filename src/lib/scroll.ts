/**
 * Where each page was scrolled to, so coming back to it lands in the same place.
 *
 * Pages scroll inside their own box (see PageScroll), not the window, and the router finds that
 * box by this id. Every page uses the same id: only one is on screen at a time, and the router
 * option `scrollToTopSelectors` names it, so a page reached for the first time starts at the top
 * instead of inheriting the last page's position.
 */
import type { ParsedLocation } from "@tanstack/react-router";

export const PAGE_SCROLL_ID = "page";
export const PAGE_SCROLL_SELECTOR = `[data-scroll-restoration-id="${PAGE_SCROLL_ID}"]`;
/**
 * The search results scroll in a box of their own, under the filters. The router is told of
 * it too: another kind, order or search is another list, and starts at its top.
 */
export const HITS_SCROLL_ID = "hits";
export const HITS_SCROLL_SELECTOR = `[data-scroll-restoration-id="${HITS_SCROLL_ID}"]`;

/**
 * What a remembered position belongs to. Usually one entry in the browser's history, so "back"
 * restores it and a fresh visit does not. The catalog is one place however it is reached: back,
 * its link in the navigation, or the acorn all return to where the list was left.
 */
export function scrollKey(location: ParsedLocation): string {
  if (location.pathname === "/") return "catalog";
  // The router's own key: the history entry, or the address before there is one.
  return location.state.__TSR_key || location.href;
}

/** For a navigation link: pressing the link of the page already open goes to its top. */
export function topIfHere(path: string) {
  if (window.location.pathname === path) {
    document.querySelector(PAGE_SCROLL_SELECTOR)?.scrollTo({ top: 0 });
  }
}
