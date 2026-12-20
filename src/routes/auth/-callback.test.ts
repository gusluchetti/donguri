import { describe, expect, it } from "vitest";
import { Route as atproto } from "./callback";
import { Route as github } from "./github/callback";
import { Route as google } from "./google/callback";

// What a scanner sends: the address read out of the bundle, with nothing the provider adds.
describe("a sign-in callback opened without the provider's code", () => {
  const routes = {
    "/auth/callback": atproto,
    "/auth/github/callback": github,
    "/auth/google/callback": google,
  };

  for (const [name, route] of Object.entries(routes)) {
    it(`${name} is the caller's mistake, not a server error`, async () => {
      const beforeLoad = route.options.beforeLoad as unknown as (opts: {
        search: object;
      }) => Promise<void>;
      for (const search of [{}, { code: "abc" }, { state: "abc" }]) {
        await expect(beforeLoad({ search })).rejects.toMatchObject({
          message: "Missing authorization code.",
          status: 400,
        });
      }
    });

    it(`${name} with the provider's error (a canceled sign-in) is not a server error either`, async () => {
      const beforeLoad = route.options.beforeLoad as unknown as (opts: {
        search: object;
      }) => Promise<void>;
      await expect(beforeLoad({ search: { error: "access_denied" } })).rejects.toMatchObject({
        message: "Sign-in was canceled or failed.",
        status: 400,
      });
    });
  }
});
