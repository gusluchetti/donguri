import { defineConfig } from "vitest/config";

// Integration tests against a real Postgres. Run with `bun run test:db`, which starts a
// throwaway database; DATABASE_URL must point at it.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.pg.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
