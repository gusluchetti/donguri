/**
 * The design system's four sounds (design/README.md, "Sound"): short, quiet, and made here
 * rather than played from files.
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
const KEY = "dg-sound";

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | undefined;
let lastTick = 0;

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

/** One note that slides from one pitch to another and dies away. */
function note(from: number, to: number, ms: number, volume: number, wait = 0): void {
  if (!ctx) return;
  const start = ctx.currentTime + wait;
  const end = start + ms / 1000;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = from < 300 ? "sine" : "triangle";
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, end);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(end + 0.01);
}

const SOUNDS = {
  press: () => note(190, 110, 45, 0.16),
  choose: () => note(540, 500, 32, 0.09),
  tick: (rating = 0) => {
    const ten = rating % 10 === 0;
    note(620 + 7 * rating, 560 + 7 * rating, ten ? 26 : 14, ten ? 0.08 : 0.045);
  },
  done: () => {
    note(660, 660, 70, 0.1);
    note(990, 990, 110, 0.1, 0.07);
  },
};

/** Play one of the four. `rating` is for the tick, which rises with it. */
export function playSound(kind: keyof typeof SOUNDS, rating?: number): void {
  const AudioContextClass = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
  if (!AudioContextClass || !soundIsOn()) return;
  ctx ??= new AudioContextClass();
  if (ctx.state === "suspended") ctx.resume();
  if (kind === "tick") {
    // A fast turn passes many ratings in one frame: one tick a frame is enough.
    if (ctx.currentTime - lastTick < 0.016) return;
    lastTick = ctx.currentTime;
  }
  SOUNDS[kind](rating);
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
