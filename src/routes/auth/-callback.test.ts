import { describe, expect, it } from "vitest";
import { Route as provider } from "./$provider/callback";
import { Route as atproto } from "./callback";

// What a scanner sends: the address read out of the bundle, with nothing the provider adds.
describe("a sign-in callback opened without the provider's code", () => {
  const routes = {
    "/auth/callback": { route: atproto, params: {} },
    "/auth/github/callback": { route: provider, params: { provider: "github" } },
    "/auth/google/callback": { route: provider, params: { provider: "google" } },
  };

  for (const [name, { route, params }] of Object.entries(routes)) {
    const beforeLoad = route.options.beforeLoad as unknown as (opts: object) => Promise<void>;

    it(`${name} is the caller's mistake, not a server error`, async () => {
      for (const search of [{}, { code: "abc" }, { state: "abc" }]) {
        await expect(beforeLoad({ params, search, context: {} })).rejects.toMatchObject({
          message: "Missing authorization code.",
          status: 400,
        });
      }
    });

    it(`${name} with the provider's error (a canceled sign-in) is not a server error either`, async () => {
      await expect(
        beforeLoad({ params, search: { error: "access_denied" }, context: {} }),
      ).rejects.toMatchObject({
        message: "Sign-in was canceled or failed.",
        status: 400,
      });
    });
  }

  it("is no page at all for a provider there is not", () => {
    const beforeLoad = provider.options.beforeLoad as unknown as (opts: object) => Promise<void>;
    expect(() => beforeLoad({ params: { provider: "myspace" }, search: {}, context: {} })).toThrow(
      expect.objectContaining({ isNotFound: true }),
    );
  });
});
