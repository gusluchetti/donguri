import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "./index";

describe("database", () => {
  it("connects", async () => {
    const rows = await getDb().execute<{ ok: number }>(sql`select 1 as ok`);
    expect(rows[0]?.ok).toBe(1);
  });

  it("has the extensions the app depends on", async () => {
    const rows = await getDb().execute<{ extname: string }>(
      sql`select extname from pg_extension where extname in ('pg_trgm', 'vector') order by extname`,
    );
    expect(rows.map((row) => row.extname)).toEqual(["pg_trgm", "vector"]);
  });
});
