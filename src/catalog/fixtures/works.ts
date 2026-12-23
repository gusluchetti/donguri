/** Works for the tests that need some in the database: see README.md for where the data is from. */
import { type ClassifiedWork, classify, isWork, type Refs } from "../classify";
import type { WikidataEntity } from "../wikidata";
import entitiesJson from "./entities.json";
import refsJson from "./refs.json";

export const entities = entitiesJson as unknown as Record<string, WikidataEntity>;

/** One of the real titles in entities.json, as the importer reads it. */
export function realWork(id: string): ClassifiedWork {
  const result = classify(entities[id], refsJson as Refs);
  if (!result.ok || !isWork(result.item)) throw new Error(`${id} rejected`);
  return result.item;
}

/** Inception under another id and name, so a catalog already in the database is left alone. */
export function madeUp(
  wikidataId: string,
  title: string,
  over: Partial<ClassifiedWork> = {},
): ClassifiedWork {
  return {
    ...realWork("Q25188"),
    wikidataId,
    title,
    originalTitle: null,
    titles: [],
    externalIds: [],
    collections: [],
    ...over,
  };
}
