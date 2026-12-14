/**
 * Going from page to page (design/README.md, "Motion"): the page fades across in 180 ms, and a
 * poster that is on both pages travels to its new place over the fade. The browser does the
 * moving, as a view transition whose rules are in layouts.css. This says when one runs, names
 * the poster that travels, and remembers where each page was reached from, so "back" can say
 * where it leads.
 */
import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";

const TITLE_PAGE = /^\/title\/([^/]+)/;

/** The page each history entry was reached from, by the entry's key. */
const cameFrom = new Map<string, string>();
/** The link to a title pressed last: its poster is the one that travels. */
let pressed: Element | null = null;
let named: HTMLElement | null = null;

/** The path of the page this history entry was opened from, when it was opened from one. */
export function cameFromPath(location: ParsedLocation): string | undefined {
  const key = location.state.__TSR_key;
  return key ? cameFrom.get(key) : undefined;
}

function name(cover: HTMLElement | null) {
  if (named) named.style.viewTransitionName = "";
  named = cover;
  // One poster at a time has the name: two with the same name stop the whole change.
  if (cover) cover.style.viewTransitionName = "poster";
}

function isOnScreen(el: Element) {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
}

/** The poster of a title on the page as it stands: the title's own, or the one beside a link to it. */
function coverOf(id: string): HTMLElement | null {
  const own = document.querySelector<HTMLElement>(
    `[data-title-poster="${CSS.escape(id)}"] [data-cover]`,
  );
  if (own) return own;
  const href = `/title/${id}`;
  const links =
    pressed?.isConnected && pressed.getAttribute("href") === href
      ? [pressed]
      : document.querySelectorAll(`main a[href="${CSS.escape(href)}"]`);
  for (const link of links) {
    // The poster is inside the link (a tile) or beside it in the same row.
    let box: Element | null = link;
    for (let up = 0; box && up < 3; up++, box = box.parentElement) {
      const cover = box.querySelector<HTMLElement>("[data-cover]");
      if (!cover) continue;
      if (isOnScreen(cover)) return cover;
      break;
    }
  }
  return null;
}

/** Call once, in the browser. */
export function setUpPageChange(router: AnyRouter) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.addEventListener(
    "click",
    (event) => {
      pressed = event.target instanceof Element ? event.target.closest('a[href^="/title/"]') : null;
    },
    true,
  );

  let traveling: string | undefined;
  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation, pathChanged }) => {
    const key = toLocation.state.__TSR_key;
    if (fromLocation && key && toLocation.state.__TSR_index > fromLocation.state.__TSR_index) {
      cameFrom.set(key, fromLocation.pathname);
    }
    // A new page fades across. The same page with another search or filter changes at once.
    const moves =
      pathChanged && !!fromLocation && !still.matches && "startViewTransition" in document;
    router.shouldViewTransition = moves;
    traveling = moves
      ? (TITLE_PAGE.exec(toLocation.pathname) ?? TITLE_PAGE.exec(fromLocation.pathname))?.[1]
      : undefined;
    name(traveling ? coverOf(traveling) : null);
  });
  // The new page is drawn and the browser has not looked at it yet: name the poster there.
  router.subscribe("onResolved", () => {
    if (!traveling) return;
    name(coverOf(traveling));
    traveling = undefined;
    pressed = null;
    setTimeout(() => name(null), 400);
  });
}
