/**
 * The reader's language: the one picked in Settings (a cookie), else their browser's, else
 * English. The words are in messages/, one file a language, and are read as `m.some_words()`
 * from ~/paraglide/messages, which the build makes. Titles stay as they are.
 *
 * Words are picked while a page is drawn, never while a file loads: one server draws pages in
 * both languages. A constant that holds words holds them behind `get`, or as the function.
 */
import { getLocale, overwriteGetLocale } from "~/paraglide/runtime";

/** For `<html lang>` and for how `Intl` writes dates, numbers and countries. */
export const language = (): "en-US" | "pt-BR" => (getLocale() === "pt" ? "pt-BR" : "en-US");

// In the browser the page says what it was drawn in. Asked again, a browser can answer otherwise
// than it told the server, and the page would be drawn over in another language.
if (typeof document !== "undefined") {
  overwriteGetLocale(() => (document.documentElement.lang === "pt-BR" ? "pt" : "en"));
}
