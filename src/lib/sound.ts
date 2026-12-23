/**
 * The design system's four sounds (design/README.md, "Sound"): short, quiet, and made here
 * rather than played from files. Which voice they have is the pack picked in Settings
 * (sound-packs.ts); these are their meanings, and the default pack's sound.
 *
 * - press: a low knock as a button, a poster or a tab of the phone's bottom bar goes down
 * - choose: a soft tap when picking in a choice
 * - tick: one per rating the knob passes, higher as the rating rises and firmer on each ten
 * - done: two rising notes on a page's main action
 *
 * Press, choose and done are played for every button, choice and main action by one listener
 * (`listenForSounds`), so no component asks for them. A page change itself is silent. One switch turns
 * all sound off, and the choice is remembered.
 */
import { type Note, PACKS, type SoundName, type SoundPack } from "./sound-packs";

const KEY = "dg-sound";

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | undefined;
let lastTick = 0;
let picked: SoundPack = "default";

/** Which pack plays from now on: the one in the person's display choices. */
export function setPack(pack: SoundPack): void {
  picked = pack;
}

export function soundIsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private browsing: the choice lasts until the page is closed.
  }
}

/** A tenth of a second of noise, made once; a longer scratch repeats it. */
let hiss: AudioBuffer | undefined;
function noiseOf(context: AudioContext): AudioBufferSourceNode {
  if (!hiss) {
    hiss = context.createBuffer(1, context.sampleRate / 10, context.sampleRate);
    const samples = hiss.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = hiss;
  source.loop = true;
  return source;
}

/** One note that slides from one pitch to another and dies away. */
function play(context: AudioContext, { wave, from, to, ms, volume, wait = 0 }: Note): void {
  const start = context.currentTime + wait;
  const end = start + ms / 1000;
  const slide = (pitch: AudioParam) => {
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, end);
  };
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  gain.connect(context.destination);

  let source: OscillatorNode | AudioBufferSourceNode;
  if (wave === "noise") {
    source = noiseOf(context);
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    slide(band.frequency);
    source.connect(band).connect(gain);
  } else {
    source = context.createOscillator();
    source.type = wave;
    slide(source.frequency);
    source.connect(gain);
  }
  source.start(start);
  source.stop(end + 0.01);
}

function running(): AudioContext | undefined {
  const AudioContextClass = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
  if (!AudioContextClass) return;
  ctx ??= new AudioContextClass();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/** Play one of the four, in the picked voice. `rating` is for the tick, which rises with it. */
export function playSound(name: SoundName, rating = 0): void {
  if (!soundIsOn()) return;
  const context = running();
  if (!context) return;
  if (name === "tick") {
    // A fast turn passes many ratings in one frame: one tick a frame is enough.
    if (context.currentTime - lastTick < 0.016) return;
    lastTick = context.currentTime;
  }
  const pack = PACKS[picked];
  for (const note of pack[name](rating)) play(context, note);
}

/** All four of a pack, one after the other, whether sound is on or not: it was asked for. */
export function previewPack(name: SoundPack): void {
  const context = running();
  if (!context) return;
  const pack = PACKS[name];
  const turns = [
    pack.press(0),
    pack.choose(0),
    ...[60, 65, 70, 75, 80].map((rating) => pack.tick(rating)),
    pack.done(0),
  ];
  const at = [0, 0.3, 0.6, 0.68, 0.76, 0.84, 0.92, 1.2];
  for (const [i, notes] of turns.entries()) {
    for (const note of notes) play(context, { ...note, wait: (note.wait ?? 0) + at[i] });
  }
}

const enabled = (el: Element) => !(el as HTMLButtonElement).disabled;

/**
 * Give every button, choice and main action its sound, by what part it is (src/parts.css).
 * Call once for the page; returns how to stop listening.
 */
export function listenForSounds(): () => void {
  const down = (event: PointerEvent) => {
    const el = (event.target as Element).closest?.(
      ".btn:not(.btn-primary), .tile, .tabbar > *, .seg > button",
    );
    if (el && enabled(el)) playSound(el.matches(".seg > button") ? "choose" : "press");
  };
  const click = (event: MouseEvent) => {
    const el = (event.target as Element).closest?.(".btn-primary");
    if (el && enabled(el)) playSound("done");
  };
  document.addEventListener("pointerdown", down);
  document.addEventListener("click", click);
  return () => {
    document.removeEventListener("pointerdown", down);
    document.removeEventListener("click", click);
  };
}
