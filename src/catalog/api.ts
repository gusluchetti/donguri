/**
 * Minimal Wikidata API client for small imports (fixture catalogs, tracing single entities).
 * Full imports read the dump instead.
 */
import type { WikidataEntity } from "./wikidata";

const USER_AGENT = "donguri-import-bot/2.0";
const API = "https://www.wikidata.org/w/api.php";
const SPARQL = "https://query.wikidata.org/sparql";
export const BATCH_SIZE = 50;
const PACE_MS = 400;

async function request(url: string, init?: RequestInit): Promise<Response> {
  let lastError: unknown;
  let wait = PACE_MS;
  for (let attempt = 0; attempt < 7; attempt++) {
    // Unauthenticated clients get a small burst allowance, so every request is paced.
    await new Promise((r) => setTimeout(r, wait));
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
  throw new Error(`Wikidata request failed: ${url.slice(0, 120)}`, { cause: lastError });
}

export interface FetchedBatch {
  entities: WikidataEntity[];
  /** Requested QID -> the QID it was merged into. */
  redirects: Record<string, string>;
  missing: string[];
}

/** Fetch up to BATCH_SIZE entities. `props` follows wbgetentities. */
export async function getEntities(ids: string[], props: string): Promise<FetchedBatch> {
  if (ids.length > BATCH_SIZE) throw new Error(`at most ${BATCH_SIZE} ids per request`);
  const params = new URLSearchParams({
    action: "wbgetentities",
    format: "json",
    ids: ids.join("|"),
    props,
    redirects: "yes",
  });
  const body = (await (await request(`${API}?${params}`)).json()) as {
    entities?: Record<
      string,
      WikidataEntity & { missing?: string; redirects?: { from: string; to: string } }
    >;
    error?: { code: string; info: string };
  };
  if (body.error) throw new Error(`Wikidata API error ${body.error.code}: ${body.error.info}`);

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
    const rest = await getEntities(dropped, props);
    batch.entities.push(...rest.entities);
    batch.missing.push(...rest.missing);
    Object.assign(batch.redirects, rest.redirects);
  }
  return batch;
}

/** Run a SPARQL query that selects ?item and return the QIDs in result order. */
export async function selectItems(query: string): Promise<string[]> {
  const response = await request(SPARQL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ query, format: "json" }),
  });
  const body = (await response.json()) as {
    results: { bindings: { item: { value: string } }[] };
  };
  const ids = body.results.bindings.map((b) => b.item.value.split("/").pop() ?? "");
  return [...new Set(ids.filter((id) => /^Q\d+$/.test(id)))];
}
