import { defineConfig } from "vitest/config";
import { paraglide } from "./paraglide.config.ts";

// Integration tests against a real Postgres. Run with `bun run test:db`, which starts a
// throwaway database; DATABASE_URL must point at it.
export default defineConfig({
  plugins: [paraglide()],
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.pg.test.ts"],
    environment: "node",
    // Only with --coverage (CI). Pages and components are left out: the browser checks run
    // those, and no test here can.
    coverage: {
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/routeTree.gen.ts", "src/paraglide/**"],
      reporter: ["text-summary", "json-summary"],
      // A floor a little under today's number: raise it as tests are added.
      thresholds: { lines: 30 },
      reportsDirectory: ".vitest/coverage-pg",
    },
    fileParallelism: false,
    // Files run one after another against one database and mock nothing, so they can share a
    // worker (and its database connection) instead of starting a fresh one per file.
    isolate: false,
    testTimeout: 20_000,
  },
});
