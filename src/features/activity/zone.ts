/** Which time zone the reader is in, kept in a cookie so the server counts their days as they do. */
export const ZONE_COOKIE = "donguri-zone";

/** Called once the page runs: the browser is the only one that knows. */
export function rememberZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const value = `${ZONE_COOKIE}=${zone}`;
  if (document.cookie.split("; ").includes(value)) return;
  // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser yet
  document.cookie = `${value}; path=/; max-age=34560000; samesite=lax`;
}
