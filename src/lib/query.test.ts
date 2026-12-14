import { QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { checkCatalogFreshness, createQueryClient, libraryChanged } from "./query";

describe("libraryChanged", () => {
  it("refetches this person's data once, not again when the fingerprint follows", async () => {
    const queryClient = createQueryClient();
    let reads = 0;
    const onScreen = new QueryObserver(queryClient, {
      queryKey: ["user", "entry", "Q1"],
      queryFn: async () => ++reads,
      staleTime: Number.POSITIVE_INFINITY,
    });
    const stop = onScreen.subscribe(() => {});
    const idle = () => vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await idle();
    checkCatalogFreshness(queryClient, "3 entries, changed at noon");
    expect(reads).toBe(1);

    // This tab saves something: one refetch, and the new fingerprint is no surprise.
    await libraryChanged(queryClient);
    expect(reads).toBe(2);
    checkCatalogFreshness(queryClient, "4 entries, changed just now");
    await idle();
    expect(reads).toBe(2);

    // Another device changes the library: the fingerprint differs and everything is refetched.
    checkCatalogFreshness(queryClient, "5 entries, changed elsewhere");
    await idle();
    expect(reads).toBe(3);

    stop();
    queryClient.clear();
  });
});
