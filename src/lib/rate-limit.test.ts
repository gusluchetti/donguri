import { expect, it } from "vitest";
import { rateLimit, visitorOf } from "./rate-limit";

it("stops a key past its limit, and lets it go on in the next window", () => {
  const allowed = rateLimit(2, 1000);
  expect([allowed("a", 0), allowed("a", 1), allowed("a", 2)]).toEqual([true, true, false]);
  expect(allowed("b", 2)).toBe(true);
  expect(allowed("a", 999)).toBe(false);
  expect(allowed("a", 1000)).toBe(true);
});

it("forgets the oldest key rather than growing for ever", () => {
  const allowed = rateLimit(1, 1000, 2);
  allowed("a", 0);
  allowed("b", 1);
  allowed("c", 2);
  expect(allowed("c", 3)).toBe(false);
  expect(allowed("a", 3)).toBe(true);
});

it("knows a visitor by the address Caddy saw, whatever the request claimed before it", () => {
  expect(visitorOf("1.1.1.1, 203.0.113.7")).toBe("203.0.113.7");
  expect(visitorOf(null)).toBe("");
});

it("takes the addresses of one IPv6 network for one visitor", () => {
  const home = visitorOf("2001:db8:0:1::5");
  expect(visitorOf("2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd")).toBe(home);
  expect(visitorOf("2001:db8:0:2::5")).not.toBe(home);
});
