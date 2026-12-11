import { defineConfig } from "vitest/config";

// Integration tests against a real Postgres. Run with `bun run test:db`, which starts a
// throwaway database; DATABASE_URL must point at it.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.pg.test.ts"],
    environment: "node",
    fileParallelism: false,
    // Files run one after another against one database and mock nothing, so they can share a
    // worker (and its database connection) instead of starting a fresh one per file.
    isolate: false,
    testTimeout: 20_000,
  },
});
