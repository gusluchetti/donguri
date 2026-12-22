/**
 * The sound packs: the design system's four sounds (see sound.ts), each pack in its own voice.
 * A sound is a few notes, written as numbers and played by sound.ts; nothing is a file. Every
 * pack keeps what the four mean: press is low, choose is soft, tick rises with the rating and is
 * firmer on each ten, done is two rising notes.
 */
import { m } from "~/paraglide/messages";

export interface Note {
  wave: OscillatorType | "noise";
  /** Pitch at the start and the end, in hertz; for noise, the band it is heard in. */
  from: number;
  to: number;
  ms: number;
  volume: number;
  /** Seconds before it starts. */
  wait?: number;
}
export type SoundName = "press" | "choose" | "tick" | "done";
type Pack = Record<SoundName, (rating: number) => Note[]>;
export type SoundPack = "default" | "retro" | "pen" | "porcelain";

const note = (
  wave: Note["wave"],
  from: number,
  to: number,
  ms: number,
  volume: number,
  wait?: number,
): Note => ({ wave, from, to, ms, volume, wait });
const onTen = (rating: number) => rating % 10 === 0;

export const PACKS: Record<SoundPack, Pack> = {
  default: {
    press: () => [note("sine", 190, 110, 45, 0.16)],
    choose: () => [note("triangle", 540, 500, 32, 0.09)],
    tick: (rating) => [
      note(
        "triangle",
        620 + 7 * rating,
        560 + 7 * rating,
        onTen(rating) ? 26 : 14,
        onTen(rating) ? 0.08 : 0.045,
      ),
    ],
    done: () => [note("triangle", 660, 660, 70, 0.1), note("triangle", 990, 990, 110, 0.1, 0.07)],
  },
  // Square waves with no slide, in steps, as a chip plays them.
  retro: {
    press: () => [note("square", 165, 165, 22, 0.05), note("square", 110, 110, 26, 0.05, 0.022)],
    choose: () => [note("square", 440, 440, 18, 0.035), note("square", 554, 554, 20, 0.035, 0.018)],
    tick: (rating) => [
      note("square", 330 + 9 * rating, 330 + 9 * rating, 12, onTen(rating) ? 0.045 : 0.022),
    ],
    done: () =>
      [523, 659, 784, 1047].map((pitch, i) =>
        note("square", pitch, pitch, i === 3 ? 110 : 45, 0.04, i * 0.05),
      ),
  },
  // A nib on paper: a scratch, with a soft tone that lingers under the longer ones.
  pen: {
    press: () => [note("noise", 1400, 700, 70, 0.1), note("sine", 150, 120, 90, 0.06)],
    choose: () => [note("noise", 2600, 3400, 60, 0.07)],
    tick: (rating) => [
      note(
        "noise",
        1800 + 22 * rating,
        2100 + 22 * rating,
        onTen(rating) ? 40 : 20,
        onTen(rating) ? 0.11 : 0.055,
      ),
    ],
    done: () => [
      note("noise", 2000, 3600, 110, 0.08),
      note("sine", 440, 440, 220, 0.06, 0.05),
      note("sine", 587, 587, 340, 0.06, 0.17),
    ],
  },
  // A cup set down: a high tone and a second one out of tune with it, ringing on.
  porcelain: {
    press: () => [note("sine", 1320, 1310, 90, 0.05), note("sine", 3550, 3540, 50, 0.018)],
    choose: () => [note("sine", 2090, 2085, 110, 0.04), note("sine", 5640, 5630, 50, 0.012)],
    tick: (rating) => [
      note(
        "sine",
        1760 + 14 * rating,
        1755 + 14 * rating,
        onTen(rating) ? 90 : 35,
        onTen(rating) ? 0.045 : 0.022,
      ),
    ],
    done: () => [
      note("sine", 1568, 1566, 260, 0.05),
      note("sine", 4230, 4225, 120, 0.014),
      note("sine", 2349, 2346, 420, 0.05, 0.1),
      note("sine", 6340, 6330, 160, 0.012, 0.1),
    ],
  },
};

export const PACK_NAMES: Record<SoundPack, string> = {
  get default() {
    return m.donguri();
  },
  get retro() {
    return m.retro_console();
  },
  get pen() {
    return m.fountain_pen();
  },
  get porcelain() {
    return m.porcelain();
  },
};
