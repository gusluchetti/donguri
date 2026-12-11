// Fails when the production build outgrows its budget. Run after `bun run build`.
//
//   bun run check:size
//
// Sizes are gzip, which is close to what a browser downloads. The budgets sit about 10% above
// the sizes measured when they were set; raise one on purpose, in the same change that needs it.
import { readdir } from "node:fs/promises";
import { join } from "node:path";

const KB = 1024;
const BUDGET = {
  "all scripts": 260 * KB,
  "largest script": 158 * KB,
  "all styles": 15 * KB,
  "server and tools (not gzipped)": 12 * 1024 * KB,
};

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)])),
  );
  return nested.flat();
}
const gzipSize = async (file: string) => Bun.gzipSync(await Bun.file(file).bytes()).length;

const client = await walk("dist/client");
if (client.length === 0) {
  console.error("dist/client is empty: run `bun run build` first");
  process.exit(1);
}
const scripts = await Promise.all(
  client.filter((file) => file.endsWith(".js") && !file.endsWith("sw.js")).map(async (file) => ({ file, size: await gzipSize(file) })),
);
const styles = await Promise.all(client.filter((file) => file.endsWith(".css")).map(gzipSize));
const largest = scripts.reduce((a, b) => (b.size > a.size ? b : a));
const server = (await walk("dist")).filter((file) => !file.startsWith(join("dist", "client")));

const measured: Record<keyof typeof BUDGET, number> = {
  "all scripts": scripts.reduce((sum, script) => sum + script.size, 0),
  "largest script": largest.size,
  "all styles": styles.reduce((sum, size) => sum + size, 0),
  "server and tools (not gzipped)": server.reduce((sum, file) => sum + Bun.file(file).size, 0),
};

let over = 0;
for (const [name, limit] of Object.entries(BUDGET) as [keyof typeof BUDGET, number][]) {
  const size = measured[name];
  const verdict = size > limit ? "OVER" : "ok  ";
  if (size > limit) over++;
  console.log(`  ${verdict}  ${name}: ${(size / KB).toFixed(0)} kB of ${(limit / KB).toFixed(0)} kB`);
}
console.log(`  largest script is ${largest.file}`);
if (over > 0) {
  console.error(`${over} size budget(s) exceeded`);
  process.exit(1);
}
