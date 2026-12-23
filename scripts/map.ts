// How the code hangs together: which folder imports which, and which lines are copies.
//
// The folders stand in layers, and an import never points up: a page may use the catalog, the
// catalog never a page. Inside one layer folders may use each other.
//
//   bun run map            # draws it: dist/map.html
//   bun run check:layers   # fails on an import that points up, a folder in no layer, or a long copy
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";

/** Top to bottom. "app" is the files right in src/, "scripts" the folder beside it. */
const LAYERS: [name: string, folders: string[]][] = [
  ["App", ["app", "scripts"]],
  ["Pages", ["routes"]],
  ["Extras", ["account", "import", "profile", "stats", "welcome", "feedback", "install"]],
  ["Your catalog", ["entries", "activity"]],
  ["Titles", ["works"]],
  ["Looks", ["display"]],
  ["Plus", ["plus"]],
  ["Sign-ins", ["auth"]],
  ["Importer", ["catalog"]],
  ["Data and parts", ["db", "components"]],
  ["Tools", ["lib", "hooks"]],
];
/** A copy this long fails the check. Shorter ones are only drawn. */
const LONGEST_COPY = 10;

const depth = new Map(LAYERS.flatMap(([, folders], i) => folders.map((name) => [name, i])));

/** The box a file is drawn in: a feature, or a folder of src. */
function folderOf(file: string): string {
  const [top, folder, feature] = file.split("/");
  if (top !== "src") return top;
  if (folder === "features") return feature;
  return file.split("/").length === 2 ? "app" : folder;
}

// Tests may reach for anything, and what is generated is nobody's to arrange.
const files = [...new Bun.Glob("{src,scripts}/**/*.{ts,tsx}").scanSync(".")]
  .filter((file) => !/\.test\.tsx?$|fixtures|^src\/paraglide\/|\.gen\.ts$|\.d\.ts$/.test(file))
  .sort();
if (files.length === 0) throw new Error("found no source files: run from the repository root");
const known = new Set(files);

function resolve(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith("~/")
    ? `src/${specifier.slice(2)}`
    : normalize(join(dirname(from), specifier));
  return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((end) => base + end)
    .find((file) => known.has(file));
}

const IMPORT = /^(?:import|export|\})[^"'\n]*?["']((?:~\/|\.)[^"'\n]+)["']|\bimport\(\s*["']((?:~\/|\.)[^"'\n]+)["']/gm;

interface Link {
  from: string;
  to: string;
  up: boolean;
  /** "src/catalog/load.ts → src/db/index.ts" */
  files: string[];
}
const links = new Map<string, Link>();
for (const file of files) {
  for (const [, named, lazy] of (await Bun.file(file).text()).matchAll(IMPORT)) {
    const target = resolve(file, named ?? lazy);
    if (!target) continue;
    const [from, to] = [folderOf(file), folderOf(target)];
    if (from === to) continue;
    const key = `${from} ${to}`;
    const up = (depth.get(from) ?? 0) > (depth.get(to) ?? 0);
    const link = links.get(key) ?? { from, to, up, files: [] };
    link.files.push(`${file} → ${target}`);
    links.set(key, link);
  }
}

interface Side {
  name: string;
  start: number;
}
interface Copy {
  lines: number;
  a: string;
  b: string;
}
async function findCopies(): Promise<Copy[]> {
  const out = await mkdtemp(join(tmpdir(), "copies-"));
  try {
    const run = Bun.spawnSync(
      ["bunx", "jscpd", "src", "scripts", "--min-lines", "5", "--min-tokens", "45"].concat(
        ["--ignore", "**/paraglide/**,**/*.gen.ts,**/*.json,**/*.jsonl.gz"],
        ["--reporters", "json", "--output", out],
      ),
    );
    if (run.exitCode !== 0) throw new Error(`jscpd failed: ${run.stderr}`);
    const { duplicates } = (await Bun.file(join(out, "jscpd-report.json")).json()) as {
      duplicates: { lines: number; firstFile: Side; secondFile: Side }[];
    };
    const at = ({ name, start }: Side) => `${name.replace(`${process.cwd()}/`, "")}:${start}`;
    return duplicates
      .map(({ lines, firstFile, secondFile }) => ({ lines, a: at(firstFile), b: at(secondFile) }))
      .sort((x, y) => y.lines - x.lines);
  } finally {
    await rm(out, { recursive: true });
  }
}
const copies = await findCopies();

const lost = [...new Set(files.map(folderOf))].filter((folder) => !depth.has(folder));
const wrong = [...links.values()].filter((link) => link.up);
const total = [...links.values()].reduce((sum, link) => sum + link.files.length, 0);

if (process.argv.includes("--check")) {
  const long = copies.filter((copy) => copy.lines >= LONGEST_COPY);
  for (const folder of lost) console.log(`no layer: ${folder} is not in the list in scripts/map.ts`);
  for (const link of wrong) for (const pair of link.files) console.log(`points up: ${pair}`);
  for (const { lines, a, b } of long) console.log(`copy: ${lines} lines, ${a} and ${b}`);
  if (lost.length + wrong.length + long.length > 0) process.exit(1);
  console.log(`layers ok: ${total} imports, none points up; no copy of ${LONGEST_COPY} lines`);
} else {
  const count = Object.fromEntries([...depth.keys()].map((name) => [name, 0]));
  for (const file of files) count[folderOf(file)] = (count[folderOf(file)] ?? 0) + 1;
  const layers = lost.length > 0 ? [["?", lost], ...LAYERS] : LAYERS;
  const data = JSON.stringify({ layers, count, links: [...links.values()], copies });
  const page = await Bun.file(join(import.meta.dir, "map.html")).text();
  await Bun.write("dist/map.html", page.replace('"DATA"', () => data.replaceAll("<", "\\u003c")));
  console.log(`file://${process.cwd()}/dist/map.html`);
}
