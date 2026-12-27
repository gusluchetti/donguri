import { afterEach, expect, it } from "vitest";
import { canWith, FEATURES, isFree } from "./features";

const was = { ...FEATURES };
afterEach(() => Object.assign(FEATURES, was));

it("opens a feature to everyone when its word in the list is free", () => {
  expect(canWith(false).stats).toBe(false);
  expect(canWith(true).stats).toBe(true);
  FEATURES.stats = "free";
  expect(canWith(false)).toMatchObject({ stats: true, "theme:paper": false });
});

it("gives everyone the year in review through January 2027, and closes it by itself", () => {
  // The last minute of the month where it ends last, twelve hours behind UTC.
  expect(isFree("year", new Date("2027-01-31T23:59:00-12:00"))).toBe(true);
  expect(canWith(false, new Date("2027-01-15T12:00:00Z"))).toMatchObject({
    year: true,
    stats: false,
  });
  expect(canWith(false, new Date("2027-02-02T00:00:00Z")).year).toBe(false);
  expect(canWith(true, new Date("2027-02-02T00:00:00Z")).year).toBe(true);
});
