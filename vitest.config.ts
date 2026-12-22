import { defineConfig } from "vitest/config";
import { paraglide } from "./paraglide.config.ts";

// Unit tests: no database, no network. Database tests live in *.pg.test.ts (vitest.pg.config.ts).
export default defineConfig({
  plugins: [paraglide()],
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.pg.test.ts", "node_modules/**"],
    environment: "node",
    // Only with --coverage (CI). Pages and components are left out: the browser checks run
    // those, and no test here can.
    coverage: {
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/routeTree.gen.ts", "src/paraglide/**"],
      reporter: ["text-summary", "json-summary"],
      // A floor a little under today's number: raise it as tests are added.
      thresholds: { lines: 38 },
      reportsDirectory: ".vitest/coverage-unit",
    },
  },
});
