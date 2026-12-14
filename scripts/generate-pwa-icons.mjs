// scripts/generate-pwa-icons.mjs
import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const PUBLIC = resolve(import.meta.dirname, "..", "public");
const acorn = await readFile(resolve(PUBLIC, "acorn.svg"));
const maskable = await readFile(resolve(PUBLIC, "icon-maskable.svg"));

// Non-maskable ("any"): the acorn on the page color. acorn.svg has no background of its own.
const BG = { r: 0x0f, g: 0x12, b: 0x16, alpha: 1 }; // the bg token

async function renderAny(size, out) {
  const inner = Math.round(size * 0.7); // padding so the acorn doesn't touch edges
  const acornPng = await sharp(acorn, { density: 1024 })
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await sharp({
    create: { width: size, height: size, channels: 4, background: BG },
  })
    .composite([{ input: acornPng, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(resolve(PUBLIC, out));
  console.log(`wrote ${out} (${size}×${size})`);
}

async function renderMaskable(size, out) {
  // icon-maskable.svg already has the page color behind it and keeps the acorn in the safe zone.
  await sharp(maskable, { density: 1024 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(resolve(PUBLIC, out));
  console.log(`wrote ${out} (${size}×${size})`);
}

// The tab icon, as the .ico browsers ask for by name: 16, 32 and 48 px images in one file.
async function renderIco(svgName, out) {
  const svg = await readFile(resolve(PUBLIC, svgName));
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(
    sizes.map((size) =>
      sharp(svg, { density: 1024 })
        .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 9 })
        .toBuffer(),
    ),
  );
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4); // color planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(pngs[i].length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += pngs[i].length;
  });
  await writeFile(resolve(PUBLIC, out), Buffer.concat([header, ...pngs]));
  console.log(`wrote ${out} (${sizes.join(", ")} px)`);
}

await Promise.all([
  renderIco("acorn.svg", "favicon.ico"),
  renderIco("acorn-dev.svg", "favicon-dev.ico"),
  renderAny(180, "icon-180.png"),
  renderAny(192, "icon-192.png"),
  renderAny(512, "icon-512.png"),
  renderMaskable(192, "manifest-icon-192.maskable.png"),
  renderMaskable(512, "manifest-icon-512.maskable.png"),
]);