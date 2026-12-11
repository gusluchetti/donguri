/**
 * Fill `works` and `work_search` from a `legacy_media` table (v1's `media`, loaded from an old
 * backup by scripts/bench-from-legacy.sh) so search can be benchmarked at full catalog size.
 * Benchmark databases only: the rows are shaped for search, not for display.
 */
import { sql } from "drizzle-orm";
import { ulid } from "ulid";
import { getDb } from "~/db";
import { searchTerms } from "~/features/works/works.search";

const out = (line: string) => process.stdout.write(`${line}\n`);
const db = getDb();
const BATCH = 2000;

interface LegacyRow {
  id: string;
  wikidata_id: string;
  title: string;
  original_title: string | null;
  aliases: string | null;
  sitelinks_count: number | null;
  animation_origin: string | null;
}

await db.execute(sql`truncate works cascade`);
let last = "";
let total = 0;
let terms = 0;
for (;;) {
  const rows = await db.execute<LegacyRow>(sql`
    select id, wikidata_id, title, original_title, aliases, sitelinks_count::int, animation_origin
    from legacy_media where id > ${last} order by id limit ${BATCH}`);
  if (rows.length === 0) break;
  last = rows[rows.length - 1].id;

  const works = rows.map((r) => ({ ...r, workId: ulid() }));
  const search = works.flatMap((w) =>
    searchTerms([w.title, w.original_title, ...(w.aliases?.split("|") ?? [])]).map((term) => ({
      work_id: w.workId,
      term,
      is_anime: w.animation_origin !== null,
      rank: w.sitelinks_count ?? 0,
    })),
  );
  await db.execute(sql`
    insert into works (id, wikidata_id, kind, is_anime, title, original_title, sitelinks)
    select * from json_to_recordset(${JSON.stringify(
      works.map((w) => ({
        id: w.workId,
        wikidata_id: w.wikidata_id,
        kind: "movie",
        is_anime: w.animation_origin !== null,
        title: w.title,
        original_title: w.original_title,
        sitelinks: w.sitelinks_count ?? 0,
      })),
    )}::json) as t(id text, wikidata_id text, kind text, is_anime boolean, title text, original_title text, sitelinks int)`);
  await db.execute(sql`
    insert into work_search (work_id, term, kind, is_anime, rank)
    select work_id, term, 'movie', is_anime, rank
    from json_to_recordset(${JSON.stringify(search)}::json) as t(work_id text, term text, is_anime boolean, rank int)
    on conflict do nothing`);
  total += works.length;
  terms += search.length;
  if (total % 50_000 < BATCH) out(`  ${total.toLocaleString("en")} works, ${terms.toLocaleString("en")} terms`);
}
await db.execute(sql`analyze works, work_search`);
out(`built ${total.toLocaleString("en")} works and ${terms.toLocaleString("en")} search terms`);
process.exit(0);
