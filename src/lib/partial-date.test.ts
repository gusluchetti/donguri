import { describe, expect, it } from "vitest";
import { formatPartialDate, writtenPrecision, yearOf } from "./partial-date";

describe("partial dates", () => {
  it("shows a date only as far as its precision vouches for", () => {
    expect(formatPartialDate("2008-02-17", "day")).toBe("Feb 17, 2008");
    expect(formatPartialDate("2008-02-01", "month")).toBe("Feb 2008");
    expect(formatPartialDate("2008-01-01", "year")).toBe("2008");
  });

  it("never prints the placeholder month or day", () => {
    // Stored as 1 January because only the year is known.
    expect(formatPartialDate("2010-01-01", "year")).not.toContain("Jan");
    expect(formatPartialDate("2010-03-01", "month")).not.toContain("1,");
  });

  it("reads the precision of a date written only as far as it is known", () => {
    expect(writtenPrecision("2008")).toBe("year");
    expect(writtenPrecision("2008-02")).toBe("month");
    expect(writtenPrecision("2008-02-17")).toBe("day");
    expect(formatPartialDate("2008-02", writtenPrecision("2008-02"))).toBe("Feb 2008");
  });

  it("takes the year at any precision", () => {
    expect(yearOf("2008-01-01")).toBe(2008);
    expect(yearOf(null)).toBeNull();
  });
});
