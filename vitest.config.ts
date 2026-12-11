import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Unit tests: no database, no network. Database tests live in *.pg.test.ts (vitest.db.config.ts).
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.pg.test.ts", "node_modules/**"],
    environment: "node",
  },
});
