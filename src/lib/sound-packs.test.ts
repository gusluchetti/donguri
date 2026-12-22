import { describe, expect, it } from "vitest";
import { type Note, PACKS, type SoundName } from "./sound-packs";

const NAMES: SoundName[] = ["press", "choose", "tick", "done"];
const loudness = (notes: Note[]) => Math.max(...notes.map((note) => note.volume));
const length = (notes: Note[]) =>
  Math.max(...notes.map((note) => (note.wait ?? 0) * 1000 + note.ms));

describe.each(Object.entries(PACKS))("the %s pack", (_, pack) => {
  it("keeps every sound short, quiet and playable", () => {
    for (const name of NAMES) {
      for (const rating of [0, 37, 100]) {
        const notes = pack[name](rating);
        expect(notes.length).toBeGreaterThan(0);
        expect(loudness(notes)).toBeLessThanOrEqual(0.16);
        expect(length(notes)).toBeLessThanOrEqual(name === "done" ? 520 : 120);
        // A pitch slides on a curve that cannot touch zero, and no ear hears past 20 kHz.
        for (const { from, to } of notes) {
          expect(Math.min(from, to)).toBeGreaterThan(20);
          expect(Math.max(from, to)).toBeLessThan(20_000);
        }
      }
    }
  });

  it("ticks higher as the rating rises, and firmer on each ten", () => {
    expect(pack.tick(80)[0].from).toBeGreaterThan(pack.tick(20)[0].from);
    expect(loudness(pack.tick(50))).toBeGreaterThan(loudness(pack.tick(51)));
  });
});
