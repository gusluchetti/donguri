// Cuts what the poster's layout needs out of the seven faces in design/reference/poster/faces:
// each letter's advance, the kerning pairs and the cap height. The outlines stay behind; the
// page draws the letters with the font files beside them. Run after the design's faces change.
//
//   bun run poster:faces
//
// Per face: `chars` and `advances` line up, one advance per character; `kerning` is pairs, each
// two characters and what to add between them. All in thousandths of the letter size.
import { readdir } from "node:fs/promises";

type Face = {
  cap: number;
  glyphs: Record<string, [number, string]>;
  kern: Record<string, number>;
};

const FROM = "design/reference/poster/faces";
const TO = "src/features/works/components/poster-faces.json";

const out: Record<string, { cap: number; chars: string; advances: string; kerning: string }> = {};
for (const file of (await readdir(FROM)).sort()) {
  const face: Face = await Bun.file(`${FROM}/${file}`).json();
  const chars = Object.keys(face.glyphs);
  out[file.replace(".json", "")] = {
    cap: face.cap,
    chars: chars.join(""),
    advances: chars.map((ch) => face.glyphs[ch][0]).join(" "),
    kerning: Object.entries(face.kern)
      .map(([pair, by]) => pair + by)
      .join(" "),
  };
}
await Bun.write(TO, `${JSON.stringify(out, null, 2)}\n`);
console.warn(`${Object.keys(out).length} faces written to ${TO}`);
