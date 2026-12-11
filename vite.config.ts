import fs from "node:fs/promises";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One id per build, shared by the browser and server bundles: it is part of every query key, so
// if the two disagreed the browser would throw away what the server rendered and fetch it again.
// Kept in the environment because the two bundles may be built from separate config loads.
process.env.BUILD_ID ||= Date.now().toString(36);

const publicUrl = process.env.PUBLIC_URL || "https://dev.donguri.app";
const publicHost = new URL(publicUrl).hostname;

export default defineConfig(({ command }) => ({
  resolve: {
    dedupe: ["react", "react-dom", "react-dom/server"],
    tsconfigPaths: true,
  },
  define: {
    __BUILD_ID__: JSON.stringify(process.env.BUILD_ID),
  },
  server: {
    port: 3000,
    allowedHosts: [publicHost],
  },
  environments: {
    // Bundle every dependency into the server build, so production needs no node_modules.
    // Builds only: the dev server must load dependencies from node_modules, because it cannot
    // run CommonJS packages such as React inline ("module is not defined").
    ssr: {
      resolve: { noExternal: command === "build" ? true : undefined },
    },
    client: {
      build: {
        rolldownOptions: {
          // Server-only code (TanStack SSR, postgres) leaks into client barrel exports
          external: [/^node:/, "os", "fs", "net", "tls", "crypto", "stream", "perf_hooks"],
        },
      },
    },
  },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    react(),
    {
      name: "sw-cache-version",
      apply: "build",
      closeBundle: async () => {
        const out = path.resolve("dist/client", "sw.js");
        try {
          await fs.access(out);
        } catch {
          // sw.js not copied yet, skip
          return;
        }
        const buildId = process.env.BUILD_ID as string;
        let src = await fs.readFile(out, "utf8");
        src = src.replace(/__SW_VERSION__/g, buildId);
        await fs.writeFile(out, src);
      },
    },
  ],
}));
