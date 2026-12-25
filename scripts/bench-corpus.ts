/**
 * Grow the catalog in a benchmark database to full size with made-up works, so search can be
 * measured against a realistic amount of data without a real import.
 *
 *   DATABASE_URL=…/donguri_bench bun run scripts/bench-corpus.ts [works=500000]
 *
 * Titles are built from the words of the catalog already loaded (the seed), sampled by how
 * often each word really occurs and whether it starts a title, so "the …" is as common as in
 * real titles and Japanese, Korean and accented words appear too. Everything is derived from
 * hashes of the row number: the same seed catalog always gives the same corpus.
 *
 * Refuses to run on a database whose name does not contain "bench" or "test".
 *
 * CI keeps the resulting database, keyed on this file, scripts/ci-bench-db.sh, the seed catalog,
 * the seed loader and the title normalizer. A change anywhere else that alters the corpus needs a bump of the
 * "bench-db-v1" key in .github/workflows/ci.yml.
 */
import { refreshSearchWords } from "~/catalog/search-words";
import { sql } from "drizzle-orm";
import { getDb } from "~/db";

const out = (line: string) => process.stdout.write(`${line}\n`);
const target = Number.parseInt(process.argv[2] ?? process.env.BENCH_WORKS ?? "500000", 10);

const database = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
if (!/bench|test/.test(database)) {
  process.stderr.write(`Refusing to add made-up works to "${database}": not a bench/test database.\n`);
  process.exit(1);
}

const db = getDb();
const started = performance.now();

await db.execute(sql`delete from works where wikidata_id like 'Q9%' and id like 'SYN%'`);
const [{ real }] = await db.execute<{ real: number }>(sql`select count(*)::int as real from works`);
if (real < 1000) {
  process.stderr.write(`Only ${real} real works to learn words from; run "bun run db:seed" first.\n`);
  process.exit(1);
}

// Building the indexes row by row is most of the cost of a million inserts. Take the secondary
// ones off, insert, and put back exactly what the migrations had defined.
const secondaryIndexes = (table: string, primaryKey: string) =>
  db.execute<{ name: string; definition: string }>(sql`
    select indexname as name, indexdef as definition from pg_indexes
    where tablename = ${table} and indexname <> ${primaryKey}`);
const indexes = await secondaryIndexes("work_search", "work_search_work_id_term_pk");
const wordIndexes = await secondaryIndexes("work_search_words", "work_search_words_work_id_word_pk");

await db.transaction(async (tx) => {
  for (const index of indexes) await tx.execute(sql.raw(`drop index "${index.name}"`));

  // A non-negative number derived from a string. Stable across machines and Postgres versions.
  await tx.execute(sql`
    create function pg_temp.h(text) returns int language sql immutable as
    $$ select ('x' || substr(md5($1), 1, 7))::bit(28)::int $$`);

  // Every word of every real title, numbered, so one can be picked by index. Numbered by the
  // text itself, never by row ids, which differ each time the seed is loaded.
  await tx.execute(sql`
    create temp table bench_words on commit drop as
    select row_number() over (order by s.term, t.ord)::int as i, t.word, t.ord = 1 as first
    from work_search s, unnest(string_to_array(s.term, ' ')) with ordinality as t(word, ord)`);
  await tx.execute(sql`
    create temp table bench_first on commit drop as
    select row_number() over (order by i)::int as i, word from bench_words where first`);
  await tx.execute(sql`create unique index on bench_words (i)`);
  await tx.execute(sql`create unique index on bench_first (i)`);

  // How many words real titles have, so made-up ones follow the same spread.
  await tx.execute(sql`
    create temp table bench_lengths on commit drop as
    select row_number() over (order by term)::int as i,
           least(cardinality(string_to_array(term, ' ')), 8) as words
    from work_search`);
  await tx.execute(sql`create unique index on bench_lengths (i)`);

  // One or two titles (v = 0, 1) per made-up work n, each as long as some real title.
  await tx.execute(sql`
    create temp table bench_terms on commit drop as
    with sizes as (
      select (select count(*)::int from bench_words) as words,
             (select count(*)::int from bench_first) as firsts
    ),
    titles as (
      select n, v, l.words as length
      from generate_series(1, ${target}::int) as n
      cross join generate_series(0, 1) as v
      cross join sizes
      join bench_lengths l on l.i = 1 + pg_temp.h(n || ':' || v || ':len') % sizes.firsts
      where v = 0 or pg_temp.h(n || ':alias') % 10 < 9
    ),
    slots as (
      select n, v, k, pg_temp.h(n || ':' || v || ':' || k) as pick
      from titles, generate_series(1, titles.length) as k
    )
    select n, v, string_agg(coalesce(f.word, w.word), ' ' order by k) as term
    from slots
    cross join sizes
    left join bench_first f on k = 1 and f.i = 1 + pick % sizes.firsts
    left join bench_words w on k > 1 and w.i = 1 + pick % sizes.words
    group by n, v`);

  // Popularity with a long tail, as in the real catalog: a few famous works, most obscure.
  await tx.execute(sql`
    insert into works (id, wikidata_id, kind, type, title, sitelinks)
    select 'SYN' || lpad(n::text, 23, '0'), 'Q9' || lpad(n::text, 9, '0'), 'movie',
           case when pg_temp.h(n || ':anime') % 20 = 0 then 'anime' else 'movie' end, term,
           (250.0 / (1 + pg_temp.h(n || ':rank') % 2000))::int
    from bench_terms where v = 0`);
  // Same id, type and rank expressions as above, so no join back to works is needed; sorted
  // so the primary-key index is filled in order rather than at random.
  await tx.execute(sql`
    insert into work_search (work_id, term, type, rank)
    select 'SYN' || lpad(n::text, 23, '0'), term,
           case when pg_temp.h(n || ':anime') % 20 = 0 then 'anime' else 'movie' end,
           (250.0 / (1 + pg_temp.h(n || ':rank') % 2000))::int
    from (select distinct n, left(term, 200) as term from bench_terms) t
    order by n, term`);
  // Abbreviations, as the importer adds them: the initials of titles of two to six words.
  await tx.execute(sql`
    insert into work_search (work_id, term, type, rank, shorthand)
    select 'SYN' || lpad(n::text, 23, '0'), initials,
           case when pg_temp.h(n || ':anime') % 20 = 0 then 'anime' else 'movie' end,
           (250.0 / (1 + pg_temp.h(n || ':rank') % 2000))::int, true
    from (
      select n, cardinality(string_to_array(term, ' ')) as words,
             (select string_agg(left(word, 1), '' order by ord)
              from unnest(string_to_array(term, ' ')) with ordinality as t(word, ord)) as initials
      from bench_terms where v = 0
    ) t
    where words between 2 and 6
    on conflict do nothing`);
  await tx.execute(sql`set local maintenance_work_mem = '256MB'`);
  for (const index of indexes) await tx.execute(sql.raw(index.definition));
});

await db.transaction(async (tx) => {
  for (const index of wordIndexes) await tx.execute(sql.raw(`drop index "${index.name}"`));
  await refreshSearchWords(tx, "all");
  await tx.execute(sql`set local maintenance_work_mem = '256MB'`);
  for (const index of wordIndexes) await tx.execute(sql.raw(index.definition));
});
await db.execute(sql`vacuum analyze works, work_search, work_search_words`);
const [{ works, terms }] = await db.execute<{ works: number; terms: number }>(
  sql`select (select count(*)::int from works) as works, (select count(*)::int from work_search) as terms`,
);
out(
  `[bench-corpus] ${works.toLocaleString("en")} works, ${terms.toLocaleString("en")} search terms in ${database} (${((performance.now() - started) / 1000).toFixed(1)} s)`,
);
process.exit(0);
