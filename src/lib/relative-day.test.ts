import { describe, expect, it } from "vitest";
import { howLong, relativeDay } from "./relative-day";

describe("relativeDay", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it("says how long ago in the largest unit that reads naturally", () => {
    expect(relativeDay(ago(0.2), now)).toBe("today");
    expect(relativeDay(ago(1), now)).toBe("yesterday");
    expect(relativeDay(ago(5), now)).toBe("5 days ago");
    expect(relativeDay(ago(20), now)).toBe("2 weeks ago");
    expect(relativeDay(ago(60), now)).toBe("8 weeks ago");
    expect(relativeDay(ago(61), now)).toBe("2 months ago");
    expect(relativeDay(ago(100), now)).toBe("3 months ago");
    expect(relativeDay(ago(365), now)).toBe("1 year ago");
    expect(relativeDay(ago(400), now)).toBe("1 year ago");
    expect(relativeDay(ago(800), now)).toBe("2 years ago");
  });

  it("reads a date written as text", () => {
    expect(relativeDay("2026-12-01T12:00:00Z", now)).toBe("13 days ago");
  });
});

describe("howLong", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  it("says days, weeks, months, then years", () => {
    expect(howLong(ago(0), now)).toBe("today");
    expect(howLong(ago(1), now)).toBe("1 day");
    expect(howLong(ago(20), now)).toBe("2 weeks");
    expect(howLong(ago(430), now)).toBe("14 months");
    expect(howLong(ago(1100), now)).toBe("3 years");
  });
});
