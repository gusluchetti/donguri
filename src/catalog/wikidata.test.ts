import { describe, expect, it } from "vitest";
import { parseTime } from "./wikidata";

const time = (text: string, precision: number) => parseTime({ time: text, precision });

describe("parseTime", () => {
  it("keeps a date as far as Wikidata knows it", () => {
    expect(time("+1972-03-24T00:00:00Z", 11)).toEqual({ date: "1972-03-24", precision: "day" });
    expect(time("+1972-03-00T00:00:00Z", 10)).toEqual({ date: "1972-03-01", precision: "month" });
    expect(time("+1972-00-00T00:00:00Z", 9)).toEqual({ date: "1972-01-01", precision: "year" });
    expect(time("+1900-00-00T00:00:00Z", 7)).toBeNull();
  });

  it("drops a day or month the calendar does not have", () => {
    // Seen in the dump: 31 April 2005 stopped a whole load.
    expect(time("+2005-04-31T00:00:00Z", 11)).toEqual({ date: "2005-04-01", precision: "month" });
    expect(time("+2023-02-29T00:00:00Z", 11)).toEqual({ date: "2023-02-01", precision: "month" });
    expect(time("+2024-02-29T00:00:00Z", 11)).toEqual({ date: "2024-02-29", precision: "day" });
    expect(time("+1999-05-00T00:00:00Z", 11)).toEqual({ date: "1999-05-01", precision: "month" });
    expect(time("+1999-00-00T00:00:00Z", 10)).toEqual({ date: "1999-01-01", precision: "year" });
    expect(time("+1999-13-05T00:00:00Z", 11)).toEqual({ date: "1999-01-01", precision: "year" });
    expect(time("+0000-01-01T00:00:00Z", 11)).toBeNull();
  });
});
