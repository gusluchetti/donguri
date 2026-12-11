import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Integration tests against a real Postgres. Run with `bun run test:db`, which starts a
// throwaway database; DATABASE_URL must point at it.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.pg.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
