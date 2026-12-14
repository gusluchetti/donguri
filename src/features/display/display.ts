/**
 * How a person likes each list shown: as a table or as posters. The choice is kept in a cookie
 * on the device, so the server draws the page that way from the first byte and nothing flips
 * after it loads, and so a choice made with no connection still holds.
 */
export type ListView = "table" | "posters";
export type Display = { catalog: ListView; search: ListView };

export const DEFAULT_DISPLAY: Display = { catalog: "posters", search: "table" };
export const DISPLAY_COOKIE = "donguri-display";
/** As long as a browser will keep a cookie. */
export const DISPLAY_MAX_AGE = 400 * 24 * 60 * 60;

const VIEWS = ["table", "posters"];

/** Reads the cookie's value; anything it does not know is left at the usual view. */
export function parseDisplay(raw: string | null | undefined): Display {
  const display = { ...DEFAULT_DISPLAY };
  for (const part of (raw ?? "").split(".")) {
    const [list, view] = part.split("-");
    if ((list === "catalog" || list === "search") && VIEWS.includes(view)) {
      display[list] = view as ListView;
    }
  }
  return display;
}

export function serializeDisplay(display: Display): string {
  return `catalog-${display.catalog}.search-${display.search}`;
}

/** The cookie's value out of `document.cookie`. */
export function displayCookieIn(cookies: string): string | undefined {
  return cookies
    .split("; ")
    .find((cookie) => cookie.startsWith(`${DISPLAY_COOKIE}=`))
    ?.slice(DISPLAY_COOKIE.length + 1);
}
