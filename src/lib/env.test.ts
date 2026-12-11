import { afterEach, describe, expect, it } from "vitest";
import { cleanEnv, getPublicUrl } from "./env";

describe("cleanEnv", () => {
  it("returns an empty string for missing values", () => {
    expect(cleanEnv(undefined)).toBe("");
    expect(cleanEnv("")).toBe("");
  });

  it("strips the surrounding quotes Docker env files keep literal", () => {
    expect(cleanEnv('"postgresql://db/donguri"')).toBe("postgresql://db/donguri");
    expect(cleanEnv("'secret'")).toBe("secret");
  });

  it("trims whitespace and leaves inner quotes alone", () => {
    expect(cleanEnv('  {"kty":"EC"}  ')).toBe('{"kty":"EC"}');
  });
});

describe("getPublicUrl", () => {
  const original = process.env.PUBLIC_URL;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.PUBLIC_URL;
    } else {
      process.env.PUBLIC_URL = original;
    }
  });

  it("drops trailing slashes", () => {
    process.env.PUBLIC_URL = "https://donguri.app//";
    expect(getPublicUrl()).toBe("https://donguri.app");
  });

  it("falls back to the dev tunnel host", () => {
    delete process.env.PUBLIC_URL;
    expect(getPublicUrl()).toBe("https://dev.donguri.app");
  });
});
