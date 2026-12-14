/**
 * Keyboard shortcuts: single keys ("J", "Shift+G", "Escape", "/") and two-key sequences
 * (["G", "G"]). One document listener serves every registered shortcut.
 *
 * Rules: Ctrl/Alt/Meta combinations are never ours. Shortcuts stay quiet while the user types in
 * a field, except Escape (override with `ignoreInputs`). A key that completes a sequence does
 * not also fire as a single key, so "f a" filters without also running the "a" shortcut.
 */
import { useEffect, useRef } from "react";
import { isInputFocused } from "./shortcuts";

export type HotkeyOptions = {
  enabled?: boolean;
  /** Stay quiet while typing in a field. Default: true, except for Escape. */
  ignoreInputs?: boolean;
};

type Single = {
  key: string;
  shift: boolean;
  enabled: () => boolean;
  ignoreInputs: () => boolean;
  run: () => void;
};
type Sequence = { first: string; second: string; enabled: () => boolean; run: () => void };

const SEQUENCE_WINDOW_MS = 1000;
const singles = new Set<Single>();
const sequences = new Set<Sequence>();
let pending: { key: string; at: number } | null = null;
let listening = false;

const isLetter = (key: string) => /^[a-z]$/.test(key);
/** Letters compare case-insensitively; whether Shift was held is checked separately. */
const normalize = (key: string) => (key.length === 1 ? key.toLowerCase() : key);

function parse(hotkey: string): { key: string; shift: boolean } {
  const parts = hotkey.split("+");
  return { key: normalize(parts.at(-1) ?? ""), shift: parts.includes("Shift") };
}

function onKeyDown(event: KeyboardEvent) {
  // A control that already used this key (an arrow in a choice, a digit on the knob) keeps it.
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = normalize(event.key);
  const typing = isInputFocused();
  const now = Date.now();

  const first = pending && now - pending.at < SEQUENCE_WINDOW_MS ? pending.key : null;
  pending = null;
  if (first && !typing && !event.shiftKey) {
    const hits = [...sequences].filter((s) => s.first === first && s.second === key && s.enabled());
    if (hits.length > 0) {
      event.preventDefault();
      for (const hit of hits) hit.run();
      return;
    }
  }

  const hits = [...singles].filter(
    (s) =>
      s.key === key &&
      // Shift only tells letters apart: "?" and "=" already say which key was meant.
      (!isLetter(key) || s.shift === event.shiftKey) &&
      s.enabled() &&
      !(typing && s.ignoreInputs()),
  );
  if (hits.length > 0) {
    event.preventDefault();
    for (const hit of hits) hit.run();
    return;
  }

  if (!typing && !event.shiftKey && [...sequences].some((s) => s.first === key && s.enabled())) {
    pending = { key, at: now };
  }
}

function register<T>(set: Set<T>, entry: T): () => void {
  if (!listening) {
    document.addEventListener("keydown", onKeyDown);
    listening = true;
  }
  set.add(entry);
  return () => {
    set.delete(entry);
  };
}

export function useHotkey(hotkey: string, callback: () => void, options: HotkeyOptions = {}) {
  const latest = useRef({ callback, options });
  latest.current = { callback, options };

  useEffect(() => {
    const { key, shift } = parse(hotkey);
    return register(singles, {
      key,
      shift,
      enabled: () => latest.current.options.enabled !== false,
      ignoreInputs: () => latest.current.options.ignoreInputs ?? key !== "Escape",
      run: () => latest.current.callback(),
    });
  }, [hotkey]);
}

export function useHotkeySequence(
  keys: readonly [string, string],
  callback: () => void,
  options: { enabled?: boolean } = {},
) {
  const latest = useRef({ callback, options });
  latest.current = { callback, options };
  const [first, second] = keys;

  useEffect(
    () =>
      register(sequences, {
        first: normalize(first),
        second: normalize(second),
        enabled: () => latest.current.options.enabled !== false,
        run: () => latest.current.callback(),
      }),
    [first, second],
  );
}
