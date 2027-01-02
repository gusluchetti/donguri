/** DID documents: turning a DID into the handle its owner currently uses. */
import { publicFetch } from "~/lib/public-fetch";

/**
 * Whether text has the form of a handle, which is a domain name. The sign-in library also takes
 * any web address there, and would have this server visit it for whoever typed it.
 */
export const isHandle = (text: string): boolean =>
  text.length <= 253 &&
  /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(text);

/** Where a DID's document lives, or null for a DID method we do not know. */
export function didDocumentUrl(did: string): string | null {
  if (did.startsWith("did:plc:")) return `https://plc.directory/${encodeURIComponent(did)}`;
  if (did.startsWith("did:web:")) {
    // did:web:example.com          -> https://example.com/.well-known/did.json
    // did:web:example.com:user:ann -> https://example.com/user/ann/did.json
    const [host, ...path] = did.slice("did:web:".length).split(":").map(decodeURIComponent);
    if (!host || /[/?#@]/.test(host)) return null;
    return path.length
      ? `https://${host}/${path.map(encodeURIComponent).join("/")}/did.json`
      : `https://${host}/.well-known/did.json`;
  }
  return null;
}

export function handleFromDocument(doc: unknown): string | null {
  const names = (doc as { alsoKnownAs?: unknown })?.alsoKnownAs;
  if (!Array.isArray(names)) return null;
  const at = names.find((n): n is string => typeof n === "string" && n.startsWith("at://"));
  return at ? at.slice("at://".length).replace(/\/+$/, "") || null : null;
}

/** The handle for a DID; the DID itself when it cannot be looked up. */
export async function resolveHandle(did: string): Promise<string> {
  const url = didDocumentUrl(did);
  if (!url) return did;
  try {
    const res = await publicFetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return did;
    return handleFromDocument(await res.json()) ?? did;
  } catch (err) {
    console.error("[auth] handle lookup failed:", err);
    return did;
  }
}
