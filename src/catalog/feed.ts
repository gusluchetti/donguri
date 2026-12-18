/**
 * A podcast's episodes, from the show's own feed. Wikidata knows the show and where its feed
 * is; the feed knows the episodes. A feed is read when its show is first opened, and again once
 * a day for shows somebody has in their catalog (the `feeds` stage).
 *
 * A feed address comes from Wikidata, which anyone can edit, so it is fetched with care: web
 * addresses only, never a machine on a private network, a time limit and a size limit.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, eq, gte, inArray, max, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { entries, podcastEpisodes, podcastFeeds, workExternalIds, works } from "~/db/schema";
import type { Counts, StageOptions } from "./stages";

export type FeedEpisode = {
  guid: string;
  title: string | null;
  /** The day it came out, "2024-03-01", or null when the feed does not say. */
  publishedOn: string | null;
  durationSeconds: number | null;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** The text of an element: CDATA unwrapped, tags dropped, character references read. */
function text(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  const plain = cdata
    ? cdata[1]
    : raw.replace(/<[^>]*>/g, "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
        if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
        const code =
          name[1].toLowerCase() === "x"
            ? Number.parseInt(name.slice(2), 16)
            : Number.parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10_ff_ff
          ? String.fromCodePoint(code)
          : whole;
      });
  return plain.replace(/\s+/g, " ").trim() || null;
}

/** The inside of the first `<name>` element in a piece of a feed. */
function element(xml: string, name: string): string | undefined {
  const found = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(xml);
  return found?.[1];
}

function attribute(xml: string, name: string, attr: string): string | null {
  const tag = new RegExp(`<${name}\\s[^>]*>`, "i").exec(xml)?.[0];
  const value = tag && new RegExp(`\\s${attr}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return value ? text(value[2] ?? value[3]) : null;
}

function day(raw: string | null): string | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** "5400", "1:30:00" or "90:00" as seconds. */
function seconds(raw: string | null): number | null {
  if (!raw || !/^\d+(:\d{1,2}){0,2}$/.test(raw)) return null;
  const total = raw.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  return total > 0 && total < 7 * 24 * 3600 ? total : null;
}

const MAX_TITLE = 300;
const MAX_GUID = 600;

/**
 * The episodes in a feed (RSS, or Atom), oldest first. An episode with no id of its own is
 * known by its audio address, then its link, then its name and day. Where a feed gives no
 * dates at all, its own order is kept, turned around: feeds list the newest first.
 */
export function parseFeed(xml: string): FeedEpisode[] {
  const atom = !/<item[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const items = xml.match(atom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi);
  const seen = new Set<string>();
  const episodes: FeedEpisode[] = [];
  for (const item of items ?? []) {
    const title = text(element(item, "title"))?.slice(0, MAX_TITLE) ?? null;
    const publishedOn = day(
      text(element(item, atom ? "published" : "pubDate")) ??
        text(element(item, "updated")) ??
        text(element(item, "dc:date")),
    );
    const guid = (
      text(element(item, atom ? "id" : "guid")) ??
      attribute(item, "enclosure", "url") ??
      (atom ? attribute(item, "link", "href") : text(element(item, "link"))) ??
      (title ? `${title}|${publishedOn ?? ""}` : null)
    )?.slice(0, MAX_GUID);
    if (!guid || seen.has(guid)) continue;
    seen.add(guid);
    episodes.push({
      guid,
      title,
      publishedOn,
      durationSeconds: seconds(text(element(item, "itunes:duration"))),
    });
  }
  episodes.reverse();
  // A stable sort: episodes of one day, and episodes with no day, stay in the feed's order.
  if (episodes.some((episode) => episode.publishedOn)) {
    episodes.sort((a, b) =>
      a.publishedOn && b.publishedOn ? a.publishedOn.localeCompare(b.publishedOn) : 0,
    );
  }
  return episodes;
}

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
      ip.startsWith("::ffff:")
    );
  }
  return true;
}

/** Throws unless the address is a web one whose host is a public machine. */
async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("not a web address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new Error("not a public address");
  }
}

const FETCH_TIMEOUT_MS = 15_000;
const MAX_FEED_BYTES = 30 * 1024 * 1024;
const MAX_REDIRECTS = 5;

/** A feed's text. Each redirect is checked like the first address. */
export async function fetchFeed(address: string): Promise<string> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: {
        "user-agent": "donguri/1.0 (+https://donguri.app)",
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5",
      },
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new Error(`the feed answered ${response.status}`);
    const reader = response.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new Error("the feed is too large");
      }
      chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  }
  throw new Error("too many redirects");
}

type Db = ReturnType<typeof getDb>;

/**
 * Store what a feed lists now. An episode already stored keeps its number, and its name and
 * day follow the feed; a new one takes the next number, in the order the new ones came out.
 * Nothing is deleted: a feed that keeps only its latest hundred still has its earlier ones here.
 */
export async function storeEpisodes(
  db: Db,
  wikidataId: string,
  listed: readonly FeedEpisode[],
): Promise<{ added: number; total: number }> {
  return db.transaction(async (tx) => {
    const stored = await tx
      .select({ guid: podcastEpisodes.guid, number: podcastEpisodes.number })
      .from(podcastEpisodes)
      .where(eq(podcastEpisodes.workWikidataId, wikidataId));
    const numberOf = new Map(stored.map((row) => [row.guid, row.number]));
    let last = stored.reduce((top, row) => Math.max(top, row.number), 0);
    let added = 0;
    const rows = listed.map((episode) => {
      let number = numberOf.get(episode.guid);
      if (number === undefined) {
        number = ++last;
        added++;
      }
      return { workWikidataId: wikidataId, number, ...episode };
    });
    for (let at = 0; at < rows.length; at += 1000) {
      await tx
        .insert(podcastEpisodes)
        .values(rows.slice(at, at + 1000))
        .onConflictDoUpdate({
          target: [podcastEpisodes.workWikidataId, podcastEpisodes.guid],
          set: {
            title: sql`excluded.title`,
            publishedOn: sql`excluded.published_on`,
            durationSeconds: sql`excluded.duration_seconds`,
          },
        });
    }
    return { added, total: last };
  });
}

/** How long a read of a feed stands before the feed is read again. */
const FRESH_MS = 20 * 60 * 60 * 1000;
/** After a failed read, how long before another try. */
const RETRY_MS = 60 * 60 * 1000;

/** Read one show's feed and store its episodes. A failure is written down, not thrown. */
export async function refreshFeed(db: Db, wikidataId: string): Promise<{ added: number } | null> {
  const [feed] = await db
    .select({ address: workExternalIds.value })
    .from(workExternalIds)
    .innerJoin(works, eq(works.id, workExternalIds.workId))
    .where(and(eq(works.wikidataId, wikidataId), eq(workExternalIds.source, "feed")))
    .limit(1);
  let error: string | null = null;
  let added = 0;
  try {
    // A show with no feed is recorded too, so its page stops asking.
    if (!feed) throw new Error("the show has no feed");
    const episodes = parseFeed(await fetchFeed(feed.address));
    if (episodes.length === 0) throw new Error("the feed lists no episodes");
    added = (await storeEpisodes(db, wikidataId, episodes)).added;
  } catch (caught) {
    error = (caught instanceof Error ? caught.message : String(caught)).slice(0, 300);
  }
  const fetchedAt = new Date();
  await db
    .insert(podcastFeeds)
    .values({ workWikidataId: wikidataId, fetchedAt, error })
    .onConflictDoUpdate({ target: podcastFeeds.workWikidataId, set: { fetchedAt, error } });
  return error ? null : { added };
}

// One read of a feed at a time per show, however many pages ask at once.
const reading = new Map<string, Promise<unknown>>();

/**
 * Called when a podcast's page is opened. A show never read is read now, so its first visitor
 * sees its episodes (up to `waitMs`; a slow feed finishes behind the page). A show last read
 * more than a day ago is read again behind the page, which shows what is stored.
 */
export async function ensureFeed(wikidataId: string, waitMs = 0): Promise<boolean> {
  const db = getDb();
  const [state] = await db
    .select()
    .from(podcastFeeds)
    .where(eq(podcastFeeds.workWikidataId, wikidataId));
  const age = state ? Date.now() - state.fetchedAt.getTime() : Number.POSITIVE_INFINITY;
  if (age < (state?.error ? RETRY_MS : FRESH_MS)) return false;
  let read = reading.get(wikidataId);
  if (!read) {
    read = refreshFeed(db, wikidataId)
      .catch(() => null)
      .finally(() => reading.delete(wikidataId));
    reading.set(wikidataId, read);
  }
  if (state) return false;
  // Never read before: the page does not wait for the show's host, it asks again shortly.
  if (waitMs <= 0) return true;
  return Promise.race([
    read.then(() => false),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(true), waitMs)),
  ]);
}

/** How many episodes of a show are stored: the highest number given out. */
export async function storedEpisodeCount(wikidataId: string): Promise<number> {
  const [row] = await getDb()
    .select({ last: max(podcastEpisodes.number) })
    .from(podcastEpisodes)
    .where(eq(podcastEpisodes.workWikidataId, wikidataId));
  return row?.last ?? 0;
}

/**
 * The `feeds` stage: read again the feed of every podcast in somebody's catalog whose last
 * read is a day old. One at a time, so no host is asked twice at once.
 */
export async function feedsStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  const due = new Date(Date.now() - FRESH_MS);
  const tracked = await db
    .selectDistinct({ id: entries.wikidataId })
    .from(entries)
    .innerJoin(works, eq(works.wikidataId, entries.wikidataId))
    .where(eq(works.kind, "podcast"));
  const all = tracked.map((row) => row.id);
  const fresh = all.length
    ? await db
        .select({ id: podcastFeeds.workWikidataId })
        .from(podcastFeeds)
        .where(and(inArray(podcastFeeds.workWikidataId, all), gte(podcastFeeds.fetchedAt, due)))
    : [];
  const read = new Set(fresh.map((row) => row.id));
  const shows = all.filter((id) => !read.has(id)).slice(0, options.limit ?? 100_000);
  options.log(`${shows.length} feeds to read`);
  let ok = 0;
  let added = 0;
  for (const id of shows) {
    const result = await refreshFeed(db, id);
    if (result) {
      ok++;
      added += result.added;
    }
  }
  return { feeds: shows.length, read: ok, failed: shows.length - ok, newEpisodes: added };
}
