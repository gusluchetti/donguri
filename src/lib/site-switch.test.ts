import { afterEach, describe, expect, it, vi } from "vitest";
import { countSwitchTap, otherSite } from "./site-switch";

describe("otherSite", () => {
  it("leads from the live site to dev, and from anywhere else to the live site", () => {
    expect(otherSite("donguri.app").origin).toBe("https://dev.donguri.app");
    expect(otherSite("dev.donguri.app").origin).toBe("https://donguri.app");
    expect(otherSite("localhost").origin).toBe("https://donguri.app");
  });
});

describe("countSwitchTap", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks on the fifth tap within three seconds, and goes only on a yes", () => {
    const location = { hostname: "donguri.app", pathname: "/catalog/Q1", search: "?a=1", href: "" };
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { location, confirm });

    for (let i = 0; i < 4; i++) countSwitchTap(1000 + i);
    expect(confirm).not.toHaveBeenCalled();
    countSwitchTap(1004);
    expect(confirm).toHaveBeenCalledWith("Go to dev mode?");
    expect(location.href).toBe("");

    confirm.mockReturnValue(true);
    for (let i = 0; i < 5; i++) countSwitchTap(2000 + i);
    expect(location.href).toBe("https://dev.donguri.app/catalog/Q1?a=1");
  });

  it("does not count slow taps", () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("window", { location: { hostname: "donguri.app" }, confirm });
    for (let i = 0; i < 8; i++) countSwitchTap(10_000 + i * 2000);
    expect(confirm).not.toHaveBeenCalled();
  });
});
