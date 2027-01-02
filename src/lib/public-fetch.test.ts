import { afterEach, describe, expect, it, vi } from "vitest";
import { isPrivateAddress, publicFetch } from "./public-fetch";

describe("isPrivateAddress", () => {
  it("refuses the machine itself and private networks, and lets public addresses through", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.9",
      "192.168.50.173",
      "169.254.169.254",
      "100.85.176.90",
      "0.0.0.0",
      "::1",
      "fd7a:115c:a1e0::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "64:ff9b::a00:1",
      "not-an-address",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    for (const address of ["8.8.8.8", "172.32.0.1", "100.63.0.1", "2606:4700::1111"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe("publicFetch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks nothing of a private machine, or without https", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const address of [
      "https://127.0.0.1:8443/",
      "https://2130706433/",
      "https://[::1]/",
      "https://localhost/",
      "https://192.168.0.1/.well-known/oauth-protected-resource",
      "http://8.8.8.8/",
    ]) {
      await expect(publicFetch(address), address).rejects.toThrow(/^not a/);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reaches a public one, and follows no redirect", async () => {
    const fetch = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetch);
    await publicFetch("https://8.8.8.8/");
    await publicFetch("https://8.8.8.8/", { redirect: "manual" });
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({ redirect: "error" }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({ redirect: "manual" }),
    );
  });
});
