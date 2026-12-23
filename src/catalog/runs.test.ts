import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { failureReason } from "./runs";

describe("failureReason", () => {
  it("tells the cause of a failed database write, not its statement", () => {
    const error = new DrizzleQueryError(
      'insert into "episodes" values ($1)',
      ["x".repeat(100_000)],
      new Error("duplicate key"),
    );
    expect(failureReason(error)).toBe("duplicate key");
  });

  it("keeps a message together with its cause", () => {
    const error = new Error("request failed: https://a.b", { cause: new Error("503 Busy") });
    expect(failureReason(error)).toBe("request failed: https://a.b: 503 Busy");
    expect(failureReason("plain")).toBe("plain");
  });
});
