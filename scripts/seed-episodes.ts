// Rebuild src/catalog/seed/episodes.jsonl.gz from the local database: the episodes of the
// seed's best-known series, so a seeded database shows episode names without the network.
//
//   bun run db:seed && bun run catalog episodes && bun scripts/seed-episodes.ts
import { desc, eq, inArray } from "drizzle-orm";
import { paths } from "~/catalog/files";
import { getDb } from "~/db";
import { episodes, seasons, works } from "~/db/schema";

const SERIES = Number.parseInt(process.argv[2] || "60", 10);

const db = getDb();
const series = await db
  .select({ id: works.wikidataId })
  .from(works)
  .where(eq(works.kind, "tv"))
  .orderBy(desc(works.sitelinks), works.wikidataId)
  .limit(SERIES);
const seasonIds = (
  await db
    .select({ id: seasons.wikidataId })
    .from(seasons)
    .where(
      inArray(
        seasons.seriesWikidataId,
        series.map((row) => row.id),
      ),
    )
).map((row) => row.id);
const rows = await db
  .select()
  .from(episodes)
  .where(inArray(episodes.seasonWikidataId, seasonIds))
  .orderBy(episodes.seasonWikidataId, episodes.number, episodes.wikidataId);

const lines = rows.map((row) => JSON.stringify(row)).join("\n");
await Bun.write(paths.seedEpisodes, Bun.gzipSync(Buffer.from(`${lines}\n`)));
process.stdout.write(
  `${rows.length} episodes of ${seasonIds.length} seasons (${SERIES} series) -> ${paths.seedEpisodes}\n`,
);
process.exit(0);
