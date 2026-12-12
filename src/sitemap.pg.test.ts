import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { works } from "~/db/schema";
import { sitemapIndex, sitemapPage, sitemapResponse } from "./sitemap";

const db = getDb();
const base = "https://example.test";
const ids = ["Q990000001", "Q990000002", "Q990000003", "Q990000004", "Q990000005"];

afterAll(async () => {
  await db.delete(works).where(inArray(works.wikidataId, ids));
});

describe("sitemap", () => {
  it("lists title pages with the day they changed, and leaves adult titles out", async () => {
    await db.insert(works).values([
      {
        wikidataId: ids[0],
        title: "a",
        kind: "movie",
        updatedAt: new Date("2026-03-04T10:00:00Z"),
      },
      { wikidataId: ids[1], title: "b", kind: "movie", isAdult: true },
      { wikidataId: ids[2], title: "c", kind: "tv" },
      { wikidataId: ids[3], title: "d", kind: "game" },
      { wikidataId: ids[4], title: "e", kind: "tv" },
    ]);

    const page = await sitemapPage(base, 0);
    expect(page).toContain(`<url><loc>${base}/</loc></url>`);
    expect(page).toContain(
      `<url><loc>${base}/catalog/${ids[0]}</loc><lastmod>2026-03-04</lastmod></url>`,
    );
    expect(page).toContain(`${base}/catalog/${ids[2]}<`);
    expect(page).not.toContain(ids[1]);
  });

  it("splits titles over pages without repeating or losing any", async () => {
    const locs = (xml: string | null) =>
      [...(xml ?? "").matchAll(/\/catalog\/(Q\d+)</g)].map((m) => m[1]);
    const all = locs(await sitemapPage(base, 0));
    const paged = [...locs(await sitemapPage(base, 0, 2)), ...locs(await sitemapPage(base, 1, 2))];
    expect(paged).toEqual(all.slice(0, 4));
    expect(paged.length).toBe(4);
    expect(new Set(paged).size).toBe(paged.length);
    // The fixed pages lead the first page only.
    expect((await sitemapPage(base, 1, 2)) ?? "").not.toContain(`<loc>${base}/</loc>`);
  });

  it("answers the index and page paths as XML, and nothing else", async () => {
    const index = await sitemapResponse("/sitemap.xml", base);
    expect(index?.headers.get("Content-Type")).toContain("application/xml");
    expect(await index?.text()).toBe(await sitemapIndex(base));
    expect(await sitemapIndex(base)).toContain(`<loc>${base}/sitemap-0.xml</loc>`);
    expect(await (await sitemapResponse("/sitemap-0.xml", base))?.text()).toContain("<urlset");
    expect(await sitemapResponse("/sitemap-x.xml", base)).toBeNull();
    expect(await sitemapResponse("/sitemap-9999.xml", base)).toBeNull();
    expect(await sitemapResponse("/catalog", base)).toBeNull();
  });
});
