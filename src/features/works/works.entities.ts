/** The named people, places, subjects and companies a work points at, for its page. */
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "~/db";
import { ENTITY_ROLES, entities, workEntities } from "~/db/schema";

/** Cast and voice cast are stored to match titles by who is in them; the page lists neither. */
export type EntityRole = Exclude<(typeof ENTITY_ROLES)[number], "cast" | "voice">;
const LISTED_ROLES = ENTITY_ROLES.filter(
  (role): role is EntityRole => role !== "cast" && role !== "voice",
);
export interface EntityGroup {
  role: EntityRole;
  items: { id: string; name: string }[];
}

/** Grouped by role, roles in the order the page lists them, each in Wikidata's order. */
export async function entitiesOf(workWikidataId: string): Promise<EntityGroup[]> {
  const rows = await getDb()
    .select({
      role: workEntities.role,
      id: entities.wikidataId,
      name: entities.name,
    })
    .from(workEntities)
    .innerJoin(entities, eq(entities.wikidataId, workEntities.entityWikidataId))
    .where(
      and(
        eq(workEntities.workWikidataId, workWikidataId),
        inArray(workEntities.role, LISTED_ROLES),
        isNotNull(entities.name),
      ),
    )
    .orderBy(asc(workEntities.ordinal));
  return LISTED_ROLES.flatMap((role) => {
    const items = rows
      .filter((row) => row.role === role)
      .map((row) => ({ id: row.id, name: row.name as string }));
    return items.length > 0 ? [{ role, items }] : [];
  });
}
