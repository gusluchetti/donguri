// One-off: restore the first Donguri's accounts and libraries from its last backup.
//
//   bun scripts/restore-legacy.ts <dump.sql>            dry run: prints what would happen
//   bun scripts/restore-legacy.ts <dump.sql> --apply    writes it
//
// Prints counts only, never names or addresses. See src/legacy/restore.ts.
import { getDb } from "~/db";
import { dumpLines, readDump, restore } from "~/legacy/restore";

const [path, flag] = process.argv.slice(2);
if (!path || (flag && flag !== "--apply")) {
  process.stderr.write("usage: bun scripts/restore-legacy.ts <dump.sql> [--apply]\n");
  process.exit(1);
}
const apply = flag === "--apply";
const dump = await readDump(dumpLines(path), ["users", "catalog_entries", "subscriptions"]);
const report = await restore(getDb(), dump, apply);
for (const [what, count] of Object.entries(report)) {
  process.stdout.write(`${what.padEnd(24)} ${count}\n`);
}
process.stdout.write(apply ? "written\n" : "dry run: nothing written (add --apply)\n");
process.exit(0);
