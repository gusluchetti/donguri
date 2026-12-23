import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "~/db";
import { collectionMembers, collections, works } from "~/db/schema";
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
        type: "movie",
        updatedAt: new Date("2026-03-04T10:00:00Z"),
      },
      { wikidataId: ids[1], title: "b", kind: "movie", type: "movie", isAdult: true },
      { wikidataId: ids[2], title: "c", kind: "tv", type: "tv" },
      { wikidataId: ids[3], title: "d", kind: "game", type: "game" },
      { wikidataId: ids[4], title: "e", kind: "tv", type: "tv" },
    ]);

    const page = await sitemapPage(base, 0);
    expect(page).toContain(`<url><loc>${base}/</loc></url>`);
    expect(page).toContain(
      `<url><loc>${base}/title/${ids[0]}</loc><lastmod>2026-03-04</lastmod></url>`,
    );
    expect(page).toContain(`${base}/title/${ids[2]}<`);
    expect(page).not.toContain(ids[1]);
  });

  it("splits titles over pages without repeating or losing any", async () => {
    const locs = (xml: string | null) =>
      [...(xml ?? "").matchAll(/\/title\/(Q\d+)</g)].map((m) => m[1]);
    const all = locs(await sitemapPage(base, 0));
    const paged = [...locs(await sitemapPage(base, 0, 2)), ...locs(await sitemapPage(base, 1, 2))];
    expect(paged).toEqual(all.slice(0, 4));
    expect(paged.length).toBe(4);
    expect(new Set(paged).size).toBe(paged.length);
    // The fixed pages lead the first page only.
    expect((await sitemapPage(base, 1, 2)) ?? "").not.toContain(`<loc>${base}/</loc>`);
  });

  it("lists the collections that have two titles to show", async () => {
    const [two, one] = ["Q990000006", "Q990000007"];
    await db.insert(collections).values([
      { wikidataId: two, type: "series", title: "Two" },
      { wikidataId: one, type: "series", title: "One, and an adult one" },
    ]);
    const member = (collectionWikidataId: string, workWikidataId: string) => ({
      collectionWikidataId,
      workWikidataId,
    });
    await db
      .insert(collectionMembers)
      .values([member(two, ids[0]), member(two, ids[2]), member(one, ids[0]), member(one, ids[1])]);
    const xml = await (await sitemapResponse("/sitemap-collections.xml", base))?.text();
    expect(xml).toContain(`<loc>${base}/collection/${two}</loc>`);
    expect(xml).not.toContain(one);
    expect(await sitemapIndex(base)).toContain(`<loc>${base}/sitemap-collections.xml</loc>`);
    await db.delete(collections).where(inArray(collections.wikidataId, [two, one]));
    await db
      .delete(collectionMembers)
      .where(inArray(collectionMembers.collectionWikidataId, [two, one]));
  });

  it("answers the index and page paths as XML, and nothing else", async () => {
    const index = await sitemapResponse("/sitemap.xml", base);
    expect(index?.headers.get("Content-Type")).toContain("application/xml");
    expect(await index?.text()).toBe(await sitemapIndex(base));
    expect(await sitemapIndex(base)).toContain(`<loc>${base}/sitemap-0.xml</loc>`);
    expect(await (await sitemapResponse("/sitemap-0.xml", base))?.text()).toContain("<urlset");
    expect(await sitemapResponse("/sitemap-x.xml", base)).toBeNull();
    expect(await sitemapResponse("/sitemap-9999.xml", base)).toBeNull();
    expect(await sitemapResponse("/search", base)).toBeNull();
  });
});
