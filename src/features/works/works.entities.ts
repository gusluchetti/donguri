/** The named people, places, subjects and companies a work points at, for its page. */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "~/db";
import { ENTITY_ROLES, entities, workEntities } from "~/db/schema";

export type EntityRole = (typeof ENTITY_ROLES)[number];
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
    .where(and(eq(workEntities.workWikidataId, workWikidataId), isNotNull(entities.name)))
    .orderBy(asc(workEntities.ordinal));
  return ENTITY_ROLES.flatMap((role) => {
    const items = rows
      .filter((row) => row.role === role)
      .map((row) => ({ id: row.id, name: row.name as string }));
    return items.length > 0 ? [{ role, items }] : [];
  });
}
