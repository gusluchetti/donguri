/** The pictures donguri keeps of titles (catalog/pictures.ts), as pages show them. Server only. */
import { inArray } from "drizzle-orm";
import { getDb } from "~/db";
import { workPictures } from "~/db/schema";
import { cleanEnv } from "~/lib/env";

type Stored = typeof workPictures.$inferSelect;

/** "s" for lists and walls, "l" for the title's own page. */
export function pictureUrl({ name, ending }: Pick<Stored, "name" | "ending">, size: "s" | "l") {
  return `${cleanEnv(process.env.IMAGES_URL) || "/img"}/${name}-${size}.${ending}`;
}

export async function picturesOf(wikidataIds: string[]): Promise<Map<string, Stored>> {
  if (wikidataIds.length === 0) return new Map();
  const rows = await getDb()
    .select()
    .from(workPictures)
    .where(inArray(workPictures.workWikidataId, wikidataIds));
  return new Map(rows.map((row) => [row.workWikidataId, row]));
}

/** The same titles, each with the address of its picture where there is one. */
export async function withPosters<T extends { wikidataId: string }>(items: T[]) {
  const pictures = await picturesOf(items.map((item) => item.wikidataId));
  return items.map((item) => {
    const picture = pictures.get(item.wikidataId);
    return { ...item, posterUrl: picture ? pictureUrl(picture, "s") : null };
  });
}
