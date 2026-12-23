/**
 * Writes the rows a title is found by: its terms (`work_search`), and the words after its first
 * and the names of the people behind it (`work_search_words`). features/works/works.search.ts
 * reads them.
 */
import { type SQL, sql } from "drizzle-orm";
import type { getDb } from "~/db";
import { searchKey } from "~/lib/search";

type Db = ReturnType<typeof getDb>;

/** Below this length a query has no useful trigrams; prefix matching is all it gets. */
export const MIN_FUZZY_LENGTH = 3;

/** Every distinct search term for a work: its titles reduced with `searchKey`. */
export function searchTerms(titles: (string | null | undefined)[]): string[] {
  const terms = new Set<string>();
  for (const title of titles) {
    const key = title ? searchKey(title).slice(0, 200) : "";
    if (key) terms.add(key);
  }
  return [...terms];
}

/**
 * Whose name finds a work. The people who made it are found by any word of their name
 * ("nolan"); the people in it only by their whole name ("tom hanks"). A film has dozens of
 * actors: by single words they would bury the titles the word was typed for, "tom" leading
 * with every film that has a Tom in it.
 */
const MAKER_ROLES = ["director", "creator", "author", "illustrator", "performer", "host"];
const CAST_ROLES = ["cast", "voice"];
const NAMED_ROLES = [...MAKER_ROLES, ...CAST_ROLES];
const roleList = (roles: string[]) => sql.raw(roles.map((role) => `'${role}'`).join(", "));
const NAMED_ROLES_SQL = roleList(NAMED_ROLES);
/** Names sent to the database in one statement. */
const NAMES_PER_STATEMENT = 5000;

/** A list of ids, as the inside of `in`. */
export function among(workIds: string[]): SQL {
  return sql`(${sql.join(
    workIds.map((id) => sql`${id}`),
    sql`, `,
  )})`;
}

/**
 * Add the word rows that lead from these people's names to their works: one for the whole
 * name ("tame impala") and, for the people who made the work, one for each word of it ("nolan").
 * With `workIds`, only for those
 * works. Call it when a person is first named, and after a work's links to people are written.
 */
export async function addNameWords(
  db: Pick<Db, "execute">,
  people: { wikidataId: string; name: string | null }[],
  workIds?: string[],
): Promise<void> {
  const named = people
    .map((person) => ({ id: person.wikidataId, key: searchKey(person.name ?? "").slice(0, 200) }))
    .filter((person) => person.key && /^Q\d+$/.test(person.id));
  for (let at = 0; at < named.length; at += NAMES_PER_STATEMENT) {
    const batch = named.slice(at, at + NAMES_PER_STATEMENT);
    // Two text[] parameters, however many names: the arrays are written out as literals.
    const ids = `{${batch.map((person) => person.id).join(",")}}`;
    const keys = `{${batch.map((person) => `"${person.key}"`).join(",")}}`;
    // The name as typed queries are compared with it, kept for whoever has a role that counts.
    await db.execute(sql`
      update entities p set search_key = n.key
      from unnest(${ids}::text[], ${keys}::text[]) as n(entity_id, key)
      where p.wikidata_id = n.entity_id and p.search_key is distinct from n.key
        and exists (
          select 1 from work_entities e
          where e.entity_wikidata_id = n.entity_id and e.role in (${NAMED_ROLES_SQL}))`);
    await db.execute(sql`
      insert into work_search_words (work_id, word, type, rank)
      select distinct on (w.id, t.word) w.id, t.word, w.type,
             coalesce((select max(s.rank) from work_search s where s.work_id = w.id), 0)
      from unnest(${ids}::text[], ${keys}::text[]) as n(entity_id, key)
      join work_entities e
        on e.entity_wikidata_id = n.entity_id and e.role in (${NAMED_ROLES_SQL})
      join works w on w.wikidata_id = e.work_wikidata_id
      cross join lateral (
        select n.key as word
        union
        select part from unnest(string_to_array(n.key, ' ')) as part
        where e.role in (${roleList(MAKER_ROLES)})
      ) t
      where char_length(t.word) >= ${sql.raw(String(MIN_FUZZY_LENGTH))}
        ${workIds ? sql`and w.id in ${among(workIds)}` : sql``}
      order by w.id, t.word
      on conflict do nothing`);
  }
}

/**
 * Write again the word rows of some works, or of every work: from their search rows, and from
 * the names of the people they are by. Call it after a work's search rows and its links to
 * people are written.
 */
export async function refreshSearchWords(
  db: Pick<Db, "execute">,
  workIds: string[] | "all",
): Promise<void> {
  if (workIds !== "all" && workIds.length === 0) return;
  const these = workIds === "all" ? sql`true` : sql`work_id in ${among(workIds)}`;
  // Every row at once is emptied, not deleted: nothing is left behind for the table to carry.
  await db.execute(
    workIds === "all"
      ? sql`truncate work_search_words`
      : sql`delete from work_search_words where ${these}`,
  );
  await db.execute(sql`
    insert into work_search_words (work_id, word, type, rank)
    select distinct on (s.work_id, t.word) s.work_id, t.word, s.type, s.rank
    from work_search s, unnest(string_to_array(s.term, ' ')) with ordinality as t(word, place)
    where not s.shorthand and t.place > 1
      and char_length(t.word) >= ${sql.raw(String(MIN_FUZZY_LENGTH))} and ${these}
    order by s.work_id, t.word`);
  const people = await db.execute<{ wikidataId: string; name: string | null }>(sql`
    select n.wikidata_id as "wikidataId", n.name from entities n
    where n.name is not null and exists (
      select 1 from work_entities e ${workIds === "all" ? sql`` : sql`join works w on w.wikidata_id = e.work_wikidata_id`}
      where e.entity_wikidata_id = n.wikidata_id and e.role in (${NAMED_ROLES_SQL})
        ${workIds === "all" ? sql`` : sql`and w.id in ${among(workIds)}`})`);
  await addNameWords(db, [...people], workIds === "all" ? undefined : workIds);
}
