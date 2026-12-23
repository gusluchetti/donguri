/**
 * A poster's trip (design/README.md, "Motion"): picked from a list it grows into its place on
 * the title's page, and on the way back it returns to its place in the list, while the page
 * fades across under it. Every other change of page happens at once. The browser does the
 * moving, as a view transition whose rules are in layouts.css. This says when one runs, names
 * the poster that travels, and remembers where each page was reached from, so "back" can say
 * where it leads. On a touch screen nothing travels: a phone draws two or three frames of a trip
 * this short, and it reads as a stutter.
 */
import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";

const TITLE_PAGE = /^\/title\/([^/]+)/;

/** The page each history entry was reached from, by the entry's key. */
const cameFrom = new Map<string, string>();
/** The link to a title pressed last: its poster is the one that travels. */
let pressed: Element | null = null;
let named: HTMLElement | null = null;
/** Takes the name off again once the trip is over. */
let tidy: ReturnType<typeof setTimeout> | undefined;

/** The path of the page this history entry was opened from, when it was opened from one. */
export function cameFromPath(location: ParsedLocation): string | undefined {
  const key = location.state.__TSR_key;
  return key ? cameFrom.get(key) : undefined;
}

/**
 * How long the poster takes to travel, in milliseconds: a short hop is quick, so it does not
 * read as the page settling late, and a trip across the screen is still seen.
 */
const TRAVEL = { least: 90, most: 160, perPixel: 0.12 };

function name(cover: HTMLElement | null) {
  // A page left quickly must not have its poster's name taken by the trip before.
  clearTimeout(tidy);
  for (const was of [named, named?.closest<HTMLElement>(".tile")]) {
    was?.style.removeProperty("view-transition-name");
    was?.style.removeProperty("content-visibility");
  }
  named = cover;
  if (!cover) return;
  // One poster at a time has the name: two with the same name stop the whole change.
  cover.style.viewTransitionName = "poster";
  // A wall draws a tile only once it is on screen, and the browser moves nothing it has not
  // drawn: the tile the poster comes back to is drawn at once.
  cover.closest<HTMLElement>(".tile")?.style.setProperty("content-visibility", "visible");
}

const middle = (el: Element) => {
  const box = el.getBoundingClientRect();
  return [box.left + box.width / 2, box.top + box.height / 2];
};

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
  // The pressed link's own poster first; a link with none (the name beside the list) sends
  // the poster of the same title's row.
  const every = document.querySelectorAll(`main a[href="${CSS.escape(href)}"]`);
  const links =
    pressed?.isConnected && pressed.getAttribute("href") === href ? [pressed, ...every] : every;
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
  const still = window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)");
  document.addEventListener(
    "click",
    (event) => {
      pressed = event.target instanceof Element ? event.target.closest('a[href^="/title/"]') : null;
    },
    true,
  );

  let traveling: string | undefined;
  let from: number[] | undefined;
  router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation, pathChanged }) => {
    const key = toLocation.state.__TSR_key;
    if (fromLocation && key && toLocation.state.__TSR_index > fromLocation.state.__TSR_index) {
      cameFrom.set(key, fromLocation.pathname);
    }
    const able =
      pathChanged && !!fromLocation && !still.matches && "startViewTransition" in document;
    traveling = able
      ? (TITLE_PAGE.exec(toLocation.pathname) ?? TITLE_PAGE.exec(fromLocation.pathname))?.[1]
      : undefined;
    name(traveling ? coverOf(traveling) : null);
    // Only with a poster on this page to set out from. Any other page changes at once.
    router.shouldViewTransition = !!named;
    from = named ? middle(named) : undefined;
  });
  // The new page is drawn and the browser has not looked at it yet: name the poster there.
  router.subscribe("onResolved", () => {
    if (!traveling) return;
    name(coverOf(traveling));
    if (named && from) {
      const [x, y] = middle(named);
      const far = Math.hypot(x - from[0], y - from[1]);
      const time = Math.min(TRAVEL.most, Math.max(TRAVEL.least, 60 + far * TRAVEL.perPixel));
      document.documentElement.style.setProperty("--poster-travel", `${Math.round(time)}ms`);
    }
    traveling = undefined;
    pressed = null;
    tidy = setTimeout(() => name(null), 400);
  });
}
