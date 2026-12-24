/** Never a place to come back to: signing in would only start again. */
const SIGNING_IN = /^\/(login|auth)(\/|$)/;

/**
 * The page to come back to after signing in, or null for one that is not this site's. It travels
 * in the address of the sign-in page, where anybody can write anything.
 */
export function backTo(address: unknown): string | null {
  if (typeof address !== "string" || address.length > 1000 || !address.startsWith("/")) return null;
  let url: URL;
  try {
    // Read as a browser would: "//elsewhere" and "/\elsewhere" are other sites.
    url = new URL(address, "http://here.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://here.invalid" || SIGNING_IN.test(url.pathname)) return null;
  const path = `${url.pathname}${url.search}${url.hash}`;
  // "/.//elsewhere" is ours when read, and another site once written down again.
  return path === "/" || path.startsWith("//") ? null : path;
}
