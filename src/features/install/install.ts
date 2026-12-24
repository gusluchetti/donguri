/**
 * Offering the install. Chrome and Edge hand over their own install prompt, which a button
 * can open. Safari on iPhone and iPad has none, only "Add to Home Screen" in its share menu,
 * so there the steps are explained instead.
 */
import { useSyncExternalStore } from "react";

const KEY = "dg-install";

/** How many titles somebody has before the install is offered unasked. */
export const OFFER_FROM = 5;

/** "later": closed for now, keep the small banner. "never": do not offer again. */
type Choice = "later" | "never" | null;

/** Chrome's install prompt, held back until someone asks for it. */
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let open = false;
let prompt: InstallPrompt | null = null;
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

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Chrome would otherwise show its own bar; ours says the same thing in the app's voice.
    event.preventDefault();
    prompt = event as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    prompt = null;
    notify();
  });
}

/**
 * One of: "hidden", "dialog" (asked for), "unasked" (never offered yet), "banner" (a small
 * reminder), "quiet".
 */
function state(): "hidden" | "dialog" | "unasked" | "banner" | "quiet" {
  if (!prompt && !inSafariTab()) return "hidden";
  if (open) return "dialog";
  const chosen = choice();
  if (chosen === null) return "unasked";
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

/** True where one tap installs; false where the steps have to be explained. */
export function useOneTapInstall() {
  return useSyncExternalStore(
    subscribe,
    () => prompt !== null,
    () => false,
  );
}

/** Open the browser's own install prompt. Declining it counts as "not now". */
export async function install() {
  if (!prompt) return;
  const asked = prompt;
  await asked.prompt();
  const { outcome } = await asked.userChoice;
  // A prompt can be used once; Chrome sends a new one if it is still worth offering.
  prompt = null;
  closeInstall(outcome === "accepted" ? "never" : "later");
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
