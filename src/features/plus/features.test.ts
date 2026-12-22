import { afterEach, expect, it } from "vitest";
import { DEFAULT_DISPLAY } from "~/features/display/display";
import { allowedLooks, canWith, FEATURES } from "./features";

const was = { ...FEATURES };
afterEach(() => Object.assign(FEATURES, was));

it("opens a feature to everyone when its word in the list is free", () => {
  expect(canWith(false).stats).toBe(false);
  expect(canWith(true).stats).toBe(true);
  FEATURES.stats = "free";
  expect(canWith(false)).toMatchObject({ stats: true, year: false });
});

it("puts back only the looks someone cannot use", () => {
  const worn = { ...DEFAULT_DISPLAY, theme: "paper", sounds: "pen", catalog: "list" } as never;
  const back = { theme: DEFAULT_DISPLAY.theme, sounds: DEFAULT_DISPLAY.sounds, catalog: "list" };
  expect(allowedLooks(worn, canWith(false))).toMatchObject(back);
  expect(allowedLooks(worn, canWith(true))).toEqual(worn);
  const themes = allowedLooks(worn, { ...canWith(false), "theme:paper": true });
  expect(themes).toMatchObject({ theme: "paper", sounds: DEFAULT_DISPLAY.sounds });
});
