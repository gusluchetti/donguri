/** The wrappings a file can come in: gzip, zip, CSV and the text of XML. No library is needed. */

export async function inflate(bytes: Uint8Array<ArrayBuffer>, format: "gzip" | "deflate-raw") {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The files in a zip, by name, read from the list at its end. */
export async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06_05_4b_50) end--;
  if (end < 0) throw new SyntaxError("not a zip");
  const files = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const head = view.getUint32(at + 42, true);
    const start = head + 30 + view.getUint16(head + 26, true) + view.getUint16(head + 28, true);
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (!/\.(json|csv|xml|opml)$/i.test(name)) continue;
    const packed = bytes.slice(start, start + size);
    files.set(
      name,
      new TextDecoder().decode(method === 0 ? packed : await inflate(packed, "deflate-raw")),
    );
  }
  return files;
}

/** The rows of a CSV as records keyed by its heading. */
export function readCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[]];
  // A cell in quotes (two quotes stand for one) or a plain one, and what ends it.
  const cell = /(?:"((?:[^"]|"")*)"|([^,\r\n]*))(,|\r?\n|$)/g;
  const body = text.replace(/^\uFEFF/, "");
  for (const [all, quoted, plain, stop] of body.matchAll(cell)) {
    if (!all) break;
    rows.at(-1)?.push(quoted?.replaceAll('""', '"') ?? plain);
    if (stop !== ",") rows.push([]);
  }
  const [heading, ...rest] = rows.filter((row) => row.length > 1);
  return rest.map((row) =>
    Object.fromEntries((heading ?? []).map((name, i) => [name, row[i] ?? ""])),
  );
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const plainText = (xml: string) =>
  xml
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
      name
        ? (ENTITIES[name] ?? all)
        : String.fromCodePoint(Number.parseInt(dec ?? hex, dec ? 10 : 16)),
    )
    .trim();
