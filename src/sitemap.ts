/**
 * The sitemap: every title page, so search engines need not find 650,000 of them by
 * following links. /sitemap.xml is an index of pages, each listing up to PAGE_SIZE titles
 * (the protocol's limit per file is 50,000 URLs), and one of series and franchises. Adult
 * titles are left out.
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { collectionMembers, collections, works } from "~/db/schema";

export const PAGE_SIZE = 50_000;
/** Pages that are not titles; they lead the first page. */
const FIXED_PATHS = ["/", "/search", "/privacy"];

const COLLECTIONS_PATH = "/sitemap-collections.xml";

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const day = (date: Date) => date.toISOString().slice(0, 10);

const listed = eq(works.isAdult, false);

/** The index: one entry per page of titles. */
export async function sitemapIndex(base: string): Promise<string> {
  const [{ n }] = await getDb().select({ n: sql<number>`count(*)::int` }).from(works).where(listed);
  const pages = Math.max(1, Math.ceil(n / PAGE_SIZE));
  const entries = Array.from(
    { length: pages },
    (_, page) => `<sitemap><loc>${base}/sitemap-${page}.xml</loc></sitemap>`,
  );
  entries.push(`<sitemap><loc>${base}${COLLECTIONS_PATH}</loc></sitemap>`);
  return `${XML}<sitemapindex ${NS}>\n${entries.join("\n")}\n</sitemapindex>\n`;
}

/**
 * One page of titles, in a fixed order so a title stays on its page between crawls.
 * Null for a page past the end.
 */
export async function sitemapPage(
  base: string,
  page: number,
  size = PAGE_SIZE,
): Promise<string | null> {
  const rows = await getDb()
    .select({ wikidataId: works.wikidataId, updatedAt: works.updatedAt })
    .from(works)
    .where(listed)
    .orderBy(asc(works.id))
    .offset(page * size)
    .limit(size);
  if (page > 0 && rows.length === 0) return null;
  const urls = rows.map(
    (row) =>
      `<url><loc>${base}/title/${row.wikidataId}</loc><lastmod>${day(row.updatedAt)}</lastmod></url>`,
  );
  if (page === 0)
    urls.unshift(...FIXED_PATHS.map((path) => `<url><loc>${base}${path}</loc></url>`));
  return `${XML}<urlset ${NS}>\n${urls.join("\n")}\n</urlset>\n`;
}

/** Series, franchises and universes with two titles or more, best known first, on one page. */
export async function sitemapCollections(base: string): Promise<string> {
  const rows = await getDb()
    .select({ wikidataId: collections.wikidataId })
    .from(collections)
    .innerJoin(
      collectionMembers,
      eq(collectionMembers.collectionWikidataId, collections.wikidataId),
    )
    .innerJoin(works, and(eq(works.wikidataId, collectionMembers.workWikidataId), listed))
    .groupBy(collections.wikidataId)
    .having(sql`count(*) > 1`)
    .orderBy(desc(collections.sitelinks), asc(collections.wikidataId))
    .limit(PAGE_SIZE);
  const urls = rows.map((row) => `<url><loc>${base}/collection/${row.wikidataId}</loc></url>`);
  return `${XML}<urlset ${NS}>\n${urls.join("\n")}\n</urlset>\n`;
}

/** The sitemap response for a path, or null if the path is not part of the sitemap. */
export async function sitemapResponse(pathname: string, base: string): Promise<Response | null> {
  const page = /^\/sitemap-(\d{1,4})\.xml$/.exec(pathname)?.[1];
  let body: string | null;
  if (page !== undefined) body = await sitemapPage(base, Number(page));
  else if (pathname === "/sitemap.xml") body = await sitemapIndex(base);
  else if (pathname === COLLECTIONS_PATH) body = await sitemapCollections(base);
  else return null;
  if (body === null) return null;
  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // The catalog changes a few times a day; a crawler asking twice in an hour gets one answer.
      "Cache-Control": "public, max-age=3600",
    },
  });
}
