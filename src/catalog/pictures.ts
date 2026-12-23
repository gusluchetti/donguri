/**
 * Posters and covers from Wikimedia Commons, kept here: donguri shows its own copy of a picture,
 * never another site's, and only of one whose license lets it.
 *
 *   pictures   weekly from cron: ask Wikidata which films and series have a poster on Commons
 *              (P3383) and which books a picture (P18) that is a cover, ask Commons for each
 *              one's license, and keep the two sizes Commons makes. A picture that left Commons,
 *              or whose license changed, leaves here too
 *
 * The files are in `picturesDir`, named by what is in them, so a browser can keep one for good
 * and a new picture has a new name. The site's Caddy serves them (deploy/caddy/site.caddy); on
 * a dev machine the app does (server.tsx).
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { count, notInArray, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { workPictures } from "~/db/schema";
import { BATCH_SIZE, type CommonsFile, commonsFiles, download, sparql } from "./api";
import { picturesDir } from "./files";
import { chunks } from "./ingest";
import type { Counts, StageOptions } from "./stages";

/** Fewer pictures found than this share of those kept now is a bad run, not news. */
const MIN_FOUND_SHARE = 0.5;

/** The licenses that let anyone keep, resize and show a copy, on a site that sells something too. */
export const isOpen = ({ licenseCode, license }: CommonsFile): boolean =>
  /^(cc0|cc-zero|pd|cc-pd|cc-by-(sa-)?\d)/i.test(licenseCode) || license === "Public domain";

/** Upright, near a poster's own shape: a still or a photo of the cast is not. */
export const isUpright = ({ width, height }: CommonsFile): boolean =>
  width > 250 && height / width >= 1.25 && height / width <= 1.8;

/**
 * Wikidata's picture of a book may be anything: the author, a scene, a statue. Its name says
 * when it is the cover or the title page.
 */
export const isCover = (file: string): boolean =>
  /cover|title[ _-]?page|first[ _]ed|1st[ _]ed|dust ?jacket|portada|couverture|titelblatt|titelseite|omslag|frontespizio|обложка/i.test(
    file,
  ) && !/back[ _]?cover|spine|discover|recover/i.test(file);

const ENTITIES: Record<string, string> = {
  amp: "&",
  copy: "©",
  lt: "<",
  gt: ">",
  quot: '"',
  nbsp: " ",
};

/** Who made it, out of Commons' HTML. Null where nobody is named. */
export function authorFrom(html: string | null): string | null {
  const text = (html ?? "")
    .replace(/<span[^>]*display:\s*none[^>]*>.*?<\/span>/gis, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (whole, name) => ENTITIES[name] ?? whole)
    .replace(/\s+/g, " ")
    .replace(/ ([.,;)])/g, "$1")
    .trim();
  if (!text || /^(unknown|anonymous|not (known|stated|credited))/i.test(text)) return null;
  return text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
}

type Picture = typeof workPictures.$inferInsert;

const nameOf = (file: CommonsFile) => file.sha1.slice(0, 16);
const endingOf = (file: CommonsFile) =>
  ({ "image/jpeg": "jpg", "image/png": "png" })[file.mime] as Picture["ending"] | undefined;

/** Books asked about in one query: all of Wikidata's at once is more than it answers in time. */
const BOOKS_PER_QUERY = 5000;

const values = (ids: string[]) => `VALUES ?item { ${ids.map((id) => `wd:${id}`).join(" ")} }`;

/** Each work's candidate files on Commons, best known work first, a work's files by name. */
async function candidates(only?: string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const add = (row: Record<string, string>, fits: (file: string) => boolean) => {
    const id = row.item.split("/").pop() as string;
    const file = decodeURIComponent(row.file.split("/").pop() as string).replaceAll("_", " ");
    if (fits(file)) found.set(id, [...(found.get(id) ?? []), file].sort());
  };
  const ours = await getDb().execute<{ id: string; kind: string }>(sql`
    select wikidata_id as id, kind from works
    where kind in ('movie', 'tv', 'book') and not is_adult
      ${only?.length ? sql`and wikidata_id = any(${sql.param(only)}::text[])` : sql``}
    order by sitelinks desc, wikidata_id`);
  const idsOf = (book: boolean) =>
    ours.filter(({ kind }) => (kind === "book") === book).map(({ id }) => id);

  const screen = new Set(idsOf(false));
  for (const row of await sparql("SELECT ?item ?file WHERE { ?item wdt:P3383 ?file }")) {
    if (screen.has(row.item.split("/").pop() as string)) add(row, () => true);
  }
  for (const ids of chunks(idsOf(true), BOOKS_PER_QUERY)) {
    const rows = await sparql(`SELECT ?item ?file WHERE { ${values(ids)} ?item wdt:P18 ?file }`);
    for (const row of rows) add(row, isCover);
  }
  return new Map(
    ours.flatMap(({ id }) => {
      const files = found.get(id);
      return files ? [[id, files] as const] : [];
    }),
  );
}

/** Keep both sizes of a file. Written aside and then renamed, so none is ever served in part. */
async function keep(file: CommonsFile): Promise<void> {
  for (const [size, address] of [
    ["s", file.small],
    ["l", file.large],
  ]) {
    const path = join(picturesDir, `${nameOf(file)}-${size}.${endingOf(file)}`);
    if (existsSync(path)) continue;
    writeFileSync(`${path}.part`, await download(address));
    renameSync(`${path}.part`, path);
  }
}

export async function picturesStage(options: StageOptions): Promise<Counts> {
  const db = getDb();
  mkdirSync(picturesDir, { recursive: true });
  const wanted = [...(await candidates(options.only))].slice(0, options.limit ?? 100_000);
  options.log(`${wanted.length} titles have a poster or a cover on Commons`);

  const files = new Map<string, CommonsFile>();
  for (const batch of chunks([...new Set(wanted.flatMap(([, names]) => names))], BATCH_SIZE)) {
    for (const [name, file] of await commonsFiles(batch)) files.set(name, file);
  }
  const chosen: { id: string; file: CommonsFile }[] = [];
  for (const [id, names] of wanted) {
    const file = names
      .map((name) => files.get(name))
      .find((one) => one && endingOf(one) && isOpen(one) && isUpright(one));
    if (file) chosen.push({ id, file });
  }
  options.log(`${chosen.length} of them are upright and under an open license`);

  const partial = !!options.only?.length || !!options.limit;
  const [{ before }] = await db.select({ before: count() }).from(workPictures);
  if (!partial && chosen.length < before * MIN_FOUND_SHARE) {
    throw new Error(`${chosen.length} pictures found, where ${before} are kept; left as it was`);
  }

  let failed = 0;
  const kept: Picture[] = [];
  for (const [at, { id, file }] of chosen.entries()) {
    try {
      await keep(file);
    } catch (error) {
      failed++;
      options.log(`  ${file.file}: ${error instanceof Error ? error.message : error}`);
      continue;
    }
    const picture: Picture = {
      workWikidataId: id,
      file: file.file,
      name: nameOf(file),
      ending: endingOf(file) as Picture["ending"],
      license: file.license,
      licenseUrl: file.licenseUrl,
      author: authorFrom(file.author),
    };
    const { workWikidataId: _, ...set } = picture;
    await db
      .insert(workPictures)
      .values(picture)
      .onConflictDoUpdate({ target: workPictures.workWikidataId, set });
    kept.push(picture);
    if ((at + 1) % 500 === 0) options.log(`  ${at + 1} kept`);
  }
  if (partial) return { found: chosen.length, kept: kept.length, failed };

  // What is no longer on Commons, or no longer open, goes: its row first, then its files.
  const ids = chosen.map(({ id }) => id);
  if (ids.length) await db.delete(workPictures).where(notInArray(workPictures.workWikidataId, ids));
  const rows = await db.select({ name: workPictures.name }).from(workPictures);
  const names = new Set(rows.map((row) => row.name));
  let removed = 0;
  for (const file of readdirSync(picturesDir)) {
    if (names.has(file.slice(0, 16)) && !file.endsWith(".part")) continue;
    rmSync(join(picturesDir, file));
    removed++;
  }
  return { found: chosen.length, kept: kept.length, failed, filesRemoved: removed };
}
