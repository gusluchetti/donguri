/**
 * A hidden way between the live site and the development one, for whoever works on both:
 * five quick taps on the logo (or on the settings title, where a phone shows no logo) ask
 * before going to the same page on the other site. The development site sits behind a
 * sign-in of its own, so for anyone else the prompt leads nowhere.
 */
const LIVE = "https://donguri.app";
const DEV = "https://dev.donguri.app";
const TAPS = 5;
const WITHIN_MS = 3000;

/** Where the switch leads from a given host, and the question to ask first. */
export function otherSite(hostname: string): { origin: string; question: string } {
  return hostname === new URL(LIVE).hostname
    ? { origin: DEV, question: "Go to dev mode?" }
    : { origin: LIVE, question: "Go to the live site?" };
}

/** Ask, then open the page being viewed on the other site. */
export function switchSite(): void {
  const { origin, question } = otherSite(window.location.hostname);
  if (window.confirm(question)) {
    window.location.href = origin + window.location.pathname + window.location.search;
  }
}

let taps: number[] = [];

/** Call on every tap of the hidden trigger; the fifth within three seconds asks. */
export function countSwitchTap(now = Date.now()): void {
  taps = [...taps.filter((at) => now - at < WITHIN_MS), now];
  if (taps.length < TAPS) return;
  taps = [];
  switchSite();
}
