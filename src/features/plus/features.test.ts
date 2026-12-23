import { afterEach, expect, it } from "vitest";
import { canWith, FEATURES } from "./features";

const was = { ...FEATURES };
afterEach(() => Object.assign(FEATURES, was));

it("opens a feature to everyone when its word in the list is free", () => {
  expect(canWith(false).stats).toBe(false);
  expect(canWith(true).stats).toBe(true);
  FEATURES.stats = "free";
  expect(canWith(false)).toMatchObject({ stats: true, year: false });
});
