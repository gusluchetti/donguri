/** Counts tries by a key, in this process's memory only. */
export function rateLimit(most: number, windowMs: number, keysKept = 10_000) {
  const counts = new Map<string, { since: number; tries: number }>();

  /** Counts one more try, and says whether it is still within the limit. */
  return (key: string, now: number = Date.now()): boolean => {
    const count = counts.get(key);
    if (count && now - count.since < windowMs) return ++count.tries <= most;
    // Added last, so the map is in order of age and the oldest is the first.
    counts.delete(key);
    if (counts.size >= keysKept) {
      for (const [old, { since }] of counts) {
        if (now - since < windowMs && counts.size < keysKept) break;
        counts.delete(old);
      }
    }
    counts.set(key, { since: now, tries: 1 });
    return most > 0;
  };
}

/**
 * Who a limit counts: an IPv4 address, or the /64 network of an IPv6 one, all of which one
 * visitor has. From the header Caddy writes, where the address it saw itself is the last.
 */
export function visitorOf(forwardedFor: string | null | undefined): string {
  const address = forwardedFor?.split(",").pop()?.trim() ?? "";
  if (!address.includes(":")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(":") : [];
    while (groups.length + after.length < 8) groups.push("0");
    groups.push(...after);
  }
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}
