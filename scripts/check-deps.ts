// Fails when package.json and the code disagree about dependencies:
//
//   - a declared package that nothing imports and no script runs (dead weight), or
//   - an imported package that is not declared (works only by accident, through another package).
//
//   bun run check:deps
import { builtinModules } from "node:module";

const pkg = await Bun.file("package.json").json();
const declared = new Set<string>([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.devDependencies ?? {}),
]);

// Packages used as a command in a package.json script rather than imported.
const COMMANDS: Record<string, string> = {
  "@biomejs/biome": "biome",
  "drizzle-kit": "drizzle-kit",
  typescript: "tsc",
};
// Packages that are needed without ever being named in our code. Each needs a reason.
const IMPLICIT: Record<string, string> = {
  "@inlang/plugin-message-format": "reads messages/, named by its path in project.inlang",
  "react-dom": "required by react and TanStack Start to render",
  "@types/bun": "types for the Bun globals",
  "@types/node": "types for node: imports",
  "@types/react-dom": "types for react-dom",
  "@vitest/coverage-v8": "what vitest loads for --coverage, which CI passes",
  concurrently: "scripts/dev.ts runs it, for the site and the tunnel together",
  jscpd: "scripts/map.ts runs it, to find copied code",
};

// Our own code: src, scripts and the config files at the top level.
const files = [
  ...new Bun.Glob("{src,scripts}/**/*.{ts,tsx,mjs,js,css}").scanSync("."),
  ...new Bun.Glob("*.{ts,mjs,js}").scanSync("."),
];
if (files.length === 0) throw new Error("found no source files: run from the repository root");

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|@plugin\s+)["']([^"'\n]+)["']/g;
const builtins = new Set(builtinModules);
const imported = new Map<string, string>(); // package → first file that imports it

for (const file of files) {
  const text = await Bun.file(file).text();
  for (const [, specifier] of text.matchAll(IMPORT)) {
    if (/^(\.|~\/|\/|node:|bun:|virtual:|#|https?:)/.test(specifier) || specifier === "bun") continue;
    const parts = specifier.split("/");
    const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    if (builtins.has(name) || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name)) continue;
    if (!imported.has(name)) imported.set(name, file);
  }
}

const scripts = Object.values(pkg.scripts ?? {}).join("\n");
const runs = (command: string) => new RegExp(`(^|[\\s"&|;])${command}(\\s|$)`, "m").test(scripts);

const unused: string[] = [];
for (const name of declared) {
  if (imported.has(name) || name in IMPLICIT) continue;
  if (name in COMMANDS && runs(COMMANDS[name])) continue;
  if (name.startsWith("@types/") && imported.has(name.slice("@types/".length))) continue;
  unused.push(name);
}
const undeclared = [...imported].filter(([name]) => !declared.has(name));
const stale = [...Object.keys(IMPLICIT), ...Object.keys(COMMANDS)].filter((name) => !declared.has(name));

for (const name of unused) console.log(`unused: ${name} is in package.json but nothing imports or runs it`);
for (const [name, file] of undeclared) console.log(`undeclared: ${name} is imported by ${file} but is not in package.json`);
for (const name of stale) console.log(`stale: ${name} is listed in scripts/check-deps.ts but is not in package.json`);

if (unused.length + undeclared.length + stale.length > 0) process.exit(1);
console.log(`dependencies ok: ${declared.size} declared, ${imported.size} imported, none unused or undeclared`);
