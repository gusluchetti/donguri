import { describe, expect, it } from "vitest";
import { backTo } from "./back-to";

describe("backTo", () => {
  it("keeps a page of this site, with its filters", () => {
    expect(backTo("/title/Q83495")).toBe("/title/Q83495");
    expect(backTo("/search?q=the+matrix&type=movie")).toBe("/search?q=the+matrix&type=movie");
  });

  it("refuses every way of writing another site", () => {
    for (const address of [
      "https://evil.example/",
      "//evil.example",
      "/\\evil.example",
      "/\t/evil.example",
      "/.//evil.example",
      "/x/..//evil.example",
      "javascript:alert(1)",
      "title/Q83495",
    ]) {
      expect(backTo(address), address).toBeNull();
    }
  });

  it("does not come back to signing in, or to home, which needs no saying", () => {
    expect(backTo("/login?to=/profile")).toBeNull();
    expect(backTo("/auth/callback?code=1")).toBeNull();
    expect(backTo("/")).toBeNull();
    expect(backTo(undefined)).toBeNull();
  });
});
