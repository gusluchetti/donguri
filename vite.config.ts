import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type UserConfig } from "vite";
import { paraglide } from "./paraglide.config.ts";

// One id per build, shared by the browser and server bundles: it is part of every query key, so
// if the two disagreed the browser would throw away what the server rendered and fetch it again.
// Kept in the environment because the two bundles may be built from separate config loads.
process.env.BUILD_ID ||= Date.now().toString(36);

// The version a build carries, such as v2026-12-16_0 (scripts/version.sh). The image is built
// without the git history, so CI works it out first and hands it in as VERSION.
function versionFromGit() {
  try {
    return execFileSync("bash", ["scripts/version.sh"], { encoding: "utf8", stdio: "pipe" }).trim();
  } catch {
    return "unversioned";
  }
}

const publicUrl = process.env.PUBLIC_URL || "https://dev.donguri.app";
const publicHost = new URL(publicUrl).hostname;

export default defineConfig(({ command }) => {
  // The dev server asks git on every request instead (src/lib/version.ts).
  if (command === "build") process.env.VERSION ||= versionFromGit();
  return config(command);
});

const config = (command: "build" | "serve"): UserConfig => ({
  resolve: {
    dedupe: ["react", "react-dom", "react-dom/server"],
    tsconfigPaths: true,
  },
  define: {
    __BUILD_ID__: JSON.stringify(process.env.BUILD_ID),
    __VERSION__: JSON.stringify(process.env.VERSION || "unversioned"),
  },
  server: {
    port: 3000,
    allowedHosts: [publicHost],
    // Claude's worktrees are whole copies of the repo inside it. Watching them reloaded the page
    // and filled the log whenever a session there edited or built anything.
    watch: { ignored: ["**/.claude/**"] },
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
    paraglide(),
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
});
