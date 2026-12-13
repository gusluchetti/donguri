/**
 * Offering the home screen install on iPhone and iPad Safari, the one place it has to be
 * explained: Safari has no install prompt, only "Add to Home Screen" in its share menu.
 */
import { useSyncExternalStore } from "react";

const KEY = "dg-install";

/** "later": closed for now, keep the small banner. "never": do not offer again. */
type Choice = "later" | "never" | null;

let open = false;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

function choice(): Choice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "later" || value === "never" ? value : null;
  } catch {
    return "never";
  }
}

/** Safari on an iPhone or iPad, in a browser tab rather than from the home screen. */
function inSafariTab(): boolean {
  const agent = navigator.userAgent;
  const apple =
    /iPhone|iPad|iPod/.test(agent) || (agent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const safari = !/CriOS|FxiOS|EdgiOS|OPiOS/.test(agent);
  const installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  return apple && safari && !installed;
}

/** One of: "hidden", "dialog" (explain it now), "banner" (a small reminder), "quiet". */
function state(): "hidden" | "dialog" | "banner" | "quiet" {
  if (!inSafariTab()) return "hidden";
  if (open) return "dialog";
  const chosen = choice();
  if (chosen === null) return "dialog";
  return chosen === "later" ? "banner" : "quiet";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** "hidden" on the server and anywhere that is not a Safari tab on an Apple touch device. */
export function useInstallOffer() {
  return useSyncExternalStore(subscribe, state, () => "hidden" as const);
}

export function showInstall() {
  open = true;
  notify();
}

export function closeInstall(remember: "later" | "never") {
  open = false;
  try {
    // "never" stays "never" when the dialog was only reopened from settings.
    if (remember === "never" || choice() === null) localStorage.setItem(KEY, remember);
  } catch {
    // No storage: the offer simply comes back next time.
  }
  notify();
}
