import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getDb } from "~/db";
import { entities, workEntities } from "~/db/schema";
import { entitiesOf } from "./works.entities";

// Made-up ids, so a catalog already in the database is left alone.
const WORK = "Q990000000701";
const [DIRECTOR, ACTOR, VOICE] = ["Q990000000702", "Q990000000703", "Q990000000704"];

const clean = async () => {
  await getDb()
    .delete(workEntities)
    .where(inArray(workEntities.workWikidataId, [WORK]));
  await getDb()
    .delete(entities)
    .where(inArray(entities.wikidataId, [DIRECTOR, ACTOR, VOICE]));
};

beforeAll(async () => {
  await clean();
  await getDb()
    .insert(entities)
    .values([
      { wikidataId: DIRECTOR, name: "A Director" },
      { wikidataId: ACTOR, name: "An Actor" },
      { wikidataId: VOICE, name: "A Voice" },
    ]);
  await getDb()
    .insert(workEntities)
    .values([
      { workWikidataId: WORK, role: "director", entityWikidataId: DIRECTOR, ordinal: 0 },
      { workWikidataId: WORK, role: "cast", entityWikidataId: ACTOR, ordinal: 0 },
      { workWikidataId: WORK, role: "voice", entityWikidataId: VOICE, ordinal: 0 },
    ]);
});
afterAll(clean);

it("lists the crew, then the cast and the voices", async () => {
  expect(await entitiesOf(WORK)).toEqual([
    { role: "director", items: [{ id: DIRECTOR, name: "A Director" }] },
    { role: "cast", items: [{ id: ACTOR, name: "An Actor" }] },
    { role: "voice", items: [{ id: VOICE, name: "A Voice" }] },
  ]);
});
