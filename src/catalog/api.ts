/**
 * Wikidata API and query service client: updates, fixture catalogs, tracing single entities.
 * Also asks Wikipedia, in English and Portuguese, for article introductions.
 * A full catalog is quicker from the dump (dump.ts), but this works for that too.
 */
import type { SummaryLanguage } from "~/db/schema";
import { type Claim, P, type WikidataEntity } from "./wikidata";

// Wikimedia asks bots for a contact URL; an identified client also gets the higher rate limit.
export const USER_AGENT = "donguri-import-bot/2.0 (https://donguri.app)";
const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";
export const BATCH_SIZE = 50;
/** Wikipedia returns at most this many introductions per request. */
export const INTROS_PER_REQUEST = 20;
const PACE_MS = 400;
/** Wikipedia asks only that requests come one at a time, which they do. */
const WIKIPEDIA_PACE_MS = 100;

/** What the client did, for a run's counts: slow runs show up as retries or refetches. */
export const apiStats = { requests: 0, retries: 0, refetched: 0 };

async function request(url: string, init?: RequestInit, pace = PACE_MS): Promise<Response> {
  let lastError: unknown;
  let wait = pace;
  for (let attempt = 0; attempt < 7; attempt++) {
    // Unauthenticated clients get a small burst allowance, so every request is paced.
    await new Promise((r) => setTimeout(r, wait));
    apiStats.requests++;
    if (attempt > 0) apiStats.retries++;
    wait = Math.min(60_000, 2000 * 2 ** attempt);
    try {
      const response = await fetch(url, {
        ...init,
        headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...init?.headers },
      });
      if (response.ok) return response;
      lastError = new Error(`${response.status} ${response.statusText}`);
      // Anything but throttling or a server fault will not get better by retrying.
      if (response.status !== 429 && response.status < 500) break;
      const retryAfter = Number.parseInt(response.headers.get("retry-after") ?? "", 10);
      if (retryAfter > 0) wait = Math.min(120_000, retryAfter * 1000);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`request failed: ${url.slice(0, 120)}`, { cause: lastError });
}

export interface FetchedBatch {
  entities: WikidataEntity[];
  /** Requested QID -> the QID it was merged into. */
  redirects: Record<string, string>;
  missing: string[];
}

/** Fetch up to BATCH_SIZE entities. `props` and `extra` follow wbgetentities. */
export async function getEntities(
  ids: string[],
  props: string,
  extra: Record<string, string> = {},
): Promise<FetchedBatch> {
  if (ids.length > BATCH_SIZE) throw new Error(`at most ${BATCH_SIZE} ids per request`);
  const params = new URLSearchParams({
    action: "wbgetentities",
    format: "json",
    ids: ids.join("|"),
    props,
    redirects: "yes",
    ...extra,
  });
  const body = (await (await request(`${API}?${params}`)).json()) as {
    entities?: Record<
      string,
      WikidataEntity & { missing?: string; redirects?: { from: string; to: string } }
    >;
    error?: { code: string; info: string };
  };
  if (body.error) {
    // An id that was never assigned fails the whole request, where a deleted one is merely
    // marked missing. Treat it as missing and ask again for the others.
    const unknown = body.error.code === "no-such-entity" && /"(Q\d+)"/.exec(body.error.info)?.[1];
    if (unknown && ids.includes(unknown)) {
      const others = ids.filter((id) => id !== unknown);
      const rest: FetchedBatch =
        others.length > 0
          ? await getEntities(others, props, extra)
          : { entities: [], redirects: {}, missing: [] };
      return { ...rest, missing: [...rest.missing, unknown] };
    }
    throw new Error(`Wikidata API error ${body.error.code}: ${body.error.info}`);
  }

  const batch: FetchedBatch = { entities: [], redirects: {}, missing: [] };
  const answered = new Set<string>();
  for (const [key, entity] of Object.entries(body.entities ?? {})) {
    answered.add(key);
    if (entity.missing !== undefined) batch.missing.push(entity.id ?? key);
    else {
      batch.entities.push(entity);
      if (entity.redirects) {
        batch.redirects[entity.redirects.from] = entity.redirects.to;
        answered.add(entity.redirects.from);
      }
    }
  }
  // The API silently drops entities once a response grows past its size limit.
  const dropped = ids.filter((id) => !answered.has(id));
  if (dropped.length > 0) {
    if (dropped.length === ids.length) throw new Error("Wikidata returned none of the ids");
    apiStats.refetched += dropped.length;
    const rest = await getEntities(dropped, props, extra);
    batch.entities.push(...rest.entities);
    batch.missing.push(...rest.missing);
    Object.assign(batch.redirects, rest.redirects);
  }
  return batch;
}

/**
 * The plain-text introductions of one Wikipedia's articles, by the title asked for. A title that
 * leads nowhere, or to a disambiguation page, has no entry.
 */
export async function wikipediaIntros(
  titles: string[],
  language: SummaryLanguage,
): Promise<Map<string, string>> {
  if (titles.length > INTROS_PER_REQUEST) {
    throw new Error(`at most ${INTROS_PER_REQUEST} titles per request`);
  }
  type Body = {
    continue?: Record<string, string>;
    query?: {
      normalized?: { from: string; to: string }[];
      redirects?: { from: string; to: string }[];
      pages?: { title: string; extract?: string; pageprops?: { disambiguation?: string } }[];
    };
  };
  const renamed = new Map<string, string>();
  const byTitle = new Map<string, string>();
  let more: Record<string, string> | undefined = {};
  // A long answer comes in parts; each part says how to ask for the next.
  for (let part = 0; more && part < 10; part++) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "extracts|pageprops",
      ppprop: "disambiguation",
      exintro: "1",
      explaintext: "1",
      exlimit: "max",
      redirects: "1",
      titles: titles.join("|"),
      ...more,
    });
    const response = await request(
      `https://${language}.wikipedia.org/w/api.php?${params}`,
      undefined,
      WIKIPEDIA_PACE_MS,
    );
    const body = (await response.json()) as Body;
    for (const step of [...(body.query?.normalized ?? []), ...(body.query?.redirects ?? [])]) {
      renamed.set(step.from, step.to);
    }
    for (const page of body.query?.pages ?? []) {
      if (page.extract && page.pageprops?.disambiguation === undefined) {
        byTitle.set(page.title, page.extract);
      }
    }
    more = body.continue;
  }
  const intros = new Map<string, string>();
  for (const asked of titles) {
    // Asked title -> normalized title -> the article a redirect leads to.
    let title = asked;
    for (let hop = 0; hop < 3 && renamed.has(title); hop++) title = renamed.get(title) as string;
    const intro = byTitle.get(title);
    if (intro) intros.set(asked, intro);
  }
  return intros;
}

/** A query that ran out of time often fits a little later, when the service is less busy. */
const CUT_SHORT_WAIT_MS = 30_000;

/**
 * Run a SPARQL query and return its rows as variable -> value. An answer cut short is asked for
 * again, `tries` times in all.
 */
export async function sparql(query: string, tries = 3): Promise<Record<string, string>[]> {
  for (let attempt = 1; ; attempt++) {
    const response = await request(SPARQL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ query, format: "json" }),
    });
    // A query that runs out of time is answered 200 with the rows it had, cut off mid-JSON.
    const body = (await response.json().catch(() => null)) as {
      results: { bindings: Record<string, { value: string }>[] };
    } | null;
    if (body) {
      return body.results.bindings.map((row) =>
        Object.fromEntries(Object.entries(row).map(([name, cell]) => [name, cell.value])),
      );
    }
    if (attempt >= tries) throw new Error("Wikidata cut its answer short");
    apiStats.retries++;
    await new Promise((r) => setTimeout(r, CUT_SHORT_WAIT_MS));
  }
}

/** Run a SPARQL query that selects ?item and return the QIDs in result order. */
export async function selectItems(query: string): Promise<string[]> {
  const ids = (await sparql(query)).map((row) => row.item?.split("/").pop() ?? "");
  return [...new Set(ids.filter((id) => /^Q\d+$/.test(id)))];
}

const CODE_PROPERTIES = [P.ISO_3166_1_ALPHA_2, P.ISO_3166_3, P.ISO_639_1, P.ISO_639_3];

/**
 * These countries and languages with nothing but their ISO codes. Fetched whole they are the
 * largest items Wikidata has: 40 of them came to 20 MB, for two letters each.
 */
export async function getCodes(ids: string[]): Promise<FetchedBatch> {
  const rows = await sparql(`
    SELECT ?item ?property ?code ?rank WHERE {
      VALUES ?item { ${ids.map((id) => `wd:${id}`).join(" ")} }
      VALUES (?property ?value) { ${CODE_PROPERTIES.map((p) => `(p:${p} ps:${p})`).join(" ")} }
      ?item ?property ?claim . ?claim ?value ?code ; wikibase:rank ?rank .
    } ORDER BY ?item ?property ?code`);
  const claims = new Map<string, Record<string, Claim[]>>();
  for (const { item, property, code, rank } of rows) {
    const [id, name] = [item, property].map((uri) => uri.split("/").pop() ?? "");
    const held = claims.get(id) ?? {};
    held[name] = [
      ...(held[name] ?? []),
      {
        // "http://wikiba.se/ontology#PreferredRank"
        rank: rank.replace(/^.*#(\w+)Rank$/, "$1").toLowerCase() as Claim["rank"],
        mainsnak: { snaktype: "value", datavalue: { type: "string", value: code } },
      },
    ];
    claims.set(id, held);
  }
  return {
    entities: [...claims].map(([id, held]) => ({ id, type: "item", claims: held })),
    redirects: {},
    missing: [],
  };
}

/** The moment the query service's data is current to. Changes after it are not visible yet. */
export async function queryServiceTime(): Promise<Date> {
  const [row] = await sparql(
    "SELECT ?at WHERE { <http://www.wikidata.org> schema:dateModified ?at }",
  );
  const at = new Date(row?.at ?? "");
  if (Number.isNaN(at.getTime())) throw new Error("the query service did not report its data time");
  return at;
}

/** A file on Wikimedia Commons, as far as keeping a copy of it goes. */
export interface CommonsFile {
  /** Its name, without "File:". */
  file: string;
  width: number;
  height: number;
  mime: string;
  sha1: string;
  /** The addresses of its smaller copies, SMALL_WIDTH and LARGE_WIDTH wide. */
  small: string;
  large: string;
  /** Commons' own code ("cc-by-sa-4.0", "pd") and wording ("CC BY-SA 4.0"). */
  licenseCode: string;
  license: string;
  licenseUrl: string | null;
  /** HTML, as the page on Commons shows it. */
  author: string | null;
}

/** Two of the widths Commons keeps ready; for any other it answers with the next one up. */
const SMALL_WIDTH = 250;
const LARGE_WIDTH = 500;

/** Up to BATCH_SIZE files on Commons, by the name asked for. One that is gone has no entry. */
export async function commonsFiles(names: string[]): Promise<Map<string, CommonsFile>> {
  type Meta = Record<string, { value: string } | undefined>;
  type Body = {
    query?: {
      normalized?: { from: string; to: string }[];
      pages?: {
        title: string;
        imageinfo?: {
          width: number;
          height: number;
          mime: string;
          sha1: string;
          url: string;
          thumburl?: string;
          extmetadata?: Meta;
        }[];
      }[];
    };
  };
  const response = await request("https://commons.wikimedia.org/w/api.php", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "imageinfo",
      iiprop: "url|size|mime|sha1|extmetadata",
      iiurlwidth: String(SMALL_WIDTH),
      iiextmetadatafilter: "License|LicenseShortName|LicenseUrl|Artist",
      titles: names.map((name) => `File:${name}`).join("|"),
    }),
  });
  const { query } = (await response.json()) as Body;
  const renamed = new Map(query?.normalized?.map(({ from, to }) => [from, to]));
  const byTitle = new Map(query?.pages?.map((page) => [page.title, page.imageinfo?.[0]]));
  const files = new Map<string, CommonsFile>();
  for (const file of names) {
    const info = byTitle.get(renamed.get(`File:${file}`) ?? `File:${file}`);
    if (!info?.thumburl) continue;
    const plain = (address: string) => address.split("?")[0];
    const small = plain(info.thumburl);
    files.set(file, {
      file,
      width: info.width,
      height: info.height,
      mime: info.mime,
      sha1: info.sha1,
      small,
      large:
        info.width > LARGE_WIDTH
          ? small.replace(`/${SMALL_WIDTH}px-`, `/${LARGE_WIDTH}px-`)
          : plain(info.url),
      licenseCode: info.extmetadata?.License?.value ?? "",
      license: info.extmetadata?.LicenseShortName?.value ?? "",
      licenseUrl: info.extmetadata?.LicenseUrl?.value || null,
      author: info.extmetadata?.Artist?.value || null,
    });
  }
  return files;
}

/** A file's bytes. */
export async function download(url: string): Promise<Uint8Array> {
  return new Uint8Array(await (await request(url, undefined, WIKIPEDIA_PACE_MS)).arrayBuffer());
}
