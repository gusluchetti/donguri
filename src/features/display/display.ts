/**
 * How a person likes each list shown: as a table, as posters or by name alone, and with or without the picked
 * title opened beside the search results, and a podcast's episodes from the newest or the oldest.
 * The choices are kept in a cookie
 * on the device, so the server draws the page that way from the first byte and nothing flips
 * after it loads, and so a choice made with no connection still holds.
 */
export type ListView = "table" | "posters" | "list";
export type Display = {
  catalog: ListView;
  search: Exclude<ListView, "list">;
  preview: "shown" | "hidden";
  episodes: "newest" | "oldest";
};

export const DEFAULT_DISPLAY: Display = {
  catalog: "posters",
  search: "table",
  preview: "shown",
  episodes: "newest",
};
export const DISPLAY_COOKIE = "donguri-display";
/** As long as a browser will keep a cookie. */
export const DISPLAY_MAX_AGE = 400 * 24 * 60 * 60;

/** What each choice can be. */
const CHOICES: { [K in keyof Display]: readonly Display[K][] } = {
  catalog: ["table", "posters", "list"],
  search: ["table", "posters"],
  preview: ["shown", "hidden"],
  episodes: ["newest", "oldest"],
};
const NAMES = Object.keys(CHOICES) as (keyof Display)[];

/** Reads the cookie's value; anything it does not know is left as it usually is. */
export function parseDisplay(raw: string | null | undefined): Display {
  const display: Record<string, string> = { ...DEFAULT_DISPLAY };
  for (const part of (raw ?? "").split(".")) {
    const [name, value] = part.split("-");
    const allowed: readonly string[] | undefined = CHOICES[name as keyof Display];
    if (allowed?.includes(value)) display[name] = value;
  }
  return display as Display;
}

export function serializeDisplay(display: Display): string {
  return NAMES.map((name) => `${name}-${display[name]}`).join(".");
}

/** The cookie's value out of `document.cookie`. */
export function displayCookieIn(cookies: string): string | undefined {
  return cookies
    .split("; ")
    .find((cookie) => cookie.startsWith(`${DISPLAY_COOKIE}=`))
    ?.slice(DISPLAY_COOKIE.length + 1);
}
