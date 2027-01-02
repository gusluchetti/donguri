/**
 * Fetching an address somebody else chose (a podcast's feed, the server of an AT Protocol
 * account) without letting it point at this machine or the private networks around it.
 * Server-side only.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** An address on the machine itself or a private network: never fetched. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (isIP(ip) === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
    if (mapped) return isPrivateAddress(mapped[1]);
    return (
      ip === "::" ||
      ip === "::1" ||
      ip.startsWith("fc") ||
      ip.startsWith("fd") ||
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb") ||
      // An IPv4 address inside an IPv6 one, which a gateway would open again.
      ip.startsWith("64:ff9b:") ||
      ip.startsWith("::ffff:")
    );
  }
  return true;
}

/** Throws unless the address is a web one whose host is a public machine. */
export async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("not a web address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new Error("not a public address");
  }
}

const TIMEOUT_MS = 30_000;

/**
 * `fetch`, for https addresses on public machines only. It never follows a redirect, which
 * could lead to a private one: asked to, it fails instead.
 *
 * The name is looked up here and once more by `fetch`, so its owner could answer differently the
 * second time. Nothing is sent to what that reaches unless it holds a certificate for the name.
 */
export async function publicFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.protocol !== "https:") throw new Error("not an https address");
  await assertPublic(url);
  return fetch(request, {
    redirect: request.redirect === "follow" ? "error" : request.redirect,
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
}
