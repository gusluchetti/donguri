import { describe, expect, it } from "vitest";
import { type Claims, plan } from "./fix";

const item = (id: string) => ({ datavalue: { value: { id } } });
const claims: Claims = {
  P136: [{ id: "Q1$a", mainsnak: item("Q5366097") }],
  P179: [
    { id: "Q1$b", mainsnak: item("Q11835640") },
    { id: "Q1$c", mainsnak: item("Q99"), qualifiers: { P1545: [{ datavalue: { value: "3" } }] } },
  ],
};

describe("plan", () => {
  it("adds a statement that is missing", () => {
    const fix = { kind: "claim", item: "Q1", property: "P136", value: "Q2281511" } as const;
    expect(plan(fix, claims)).toEqual([
      {
        action: "wbcreateclaim",
        entity: "Q1",
        property: "P136",
        snaktype: "value",
        value: '{"entity-type":"item","numeric-id":2281511}',
      },
    ]);
    expect(plan(fix, {})).toHaveLength(1);
  });

  it("follows a new statement with its reference", () => {
    const steps = plan(
      { kind: "claim", item: "Q1", property: "P136", value: "Q2", ref: "https://example.org/a" },
      claims,
    );
    expect(steps.map((s) => s.action)).toEqual(["wbcreateclaim", "wbsetreference"]);
    expect(steps[1]?.snaks).toContain("https://example.org/a");
    expect(steps[1]?.statement).toBeUndefined();
  });

  it("puts a qualifier's reference on the statement it qualifies", () => {
    const steps = plan(
      {
        kind: "qualifier",
        item: "Q1",
        property: "P179",
        value: "Q11835640",
        qualifier: "P1545",
        text: "7",
        ref: "https://example.org/b",
      },
      claims,
      "2026-12-18",
    );
    expect(steps[1]).toMatchObject({ action: "wbsetreference", statement: "Q1$b" });
    expect(steps[1]?.snaks).toContain("+2026-12-18T00:00:00Z");
  });

  it("does nothing when Wikidata already says it", () => {
    expect(
      plan({ kind: "claim", item: "Q1", property: "P136", value: "Q5366097" }, claims),
    ).toEqual([]);
    expect(
      plan(
        {
          kind: "qualifier",
          item: "Q1",
          property: "P179",
          value: "Q99",
          qualifier: "P1545",
          text: "3",
        },
        claims,
      ),
    ).toEqual([]);
  });

  it("puts a qualifier on the statement with that value", () => {
    expect(
      plan(
        {
          kind: "qualifier",
          item: "Q1",
          property: "P179",
          value: "Q11835640",
          qualifier: "P1545",
          text: "7",
        },
        claims,
      ),
    ).toEqual([
      {
        action: "wbsetqualifier",
        claim: "Q1$b",
        property: "P1545",
        snaktype: "value",
        value: '"7"',
      },
    ]);
  });

  describe("a date", () => {
    const julian = "http://www.wikidata.org/entity/Q1985786";
    const on = (time: string, precision: number, calendarmodel = julian) => ({
      datavalue: { value: { time, precision, calendarmodel } },
    });
    const dates: Claims = {
      P577: [
        {
          id: "Q1$typo",
          mainsnak: on("+2041-03-07T00:00:00Z", 11),
          references: [{ snaks: { P143: [], P813: [] } }],
        },
        { id: "Q1$year", mainsnak: on("+1999-00-00T00:00:00Z", 9) },
        {
          id: "Q1$sourced",
          mainsnak: on("+2001-05-00T00:00:00Z", 10),
          references: [{ snaks: { P854: [] } }],
        },
      ],
    };
    const fix = {
      kind: "date",
      item: "Q1",
      property: "P577",
      ref: "https://example.org/c",
    } as const;

    it("corrects the statement that has the old date, keeping its calendar", () => {
      const steps = plan({ ...fix, old: "2041-03-07", value: "2014-03-07" }, dates, "2026-12-18");
      expect(steps[0]).toMatchObject({ action: "wbsetclaimvalue", claim: "Q1$typo" });
      expect(JSON.parse(steps[0]?.value ?? "")).toMatchObject({
        time: "+2014-03-07T00:00:00Z",
        precision: 11,
        calendarmodel: julian,
      });
      expect(steps[1]).toMatchObject({ action: "wbsetreference", statement: "Q1$typo" });
    });

    it("writes a year or a month at that precision", () => {
      const [step] = plan({ ...fix, old: "1999", value: "1998-11" }, dates);
      expect(JSON.parse(step?.value ?? "")).toMatchObject({
        time: "+1998-11-00T00:00:00Z",
        precision: 10,
      });
    });

    it("does nothing when the right date is already there", () => {
      expect(plan({ ...fix, old: "2041-03-07", value: "1999" }, dates)).toEqual([]);
    });

    it("refuses a date that is not there, at another precision, or with its own source", () => {
      expect(() => plan({ ...fix, old: "2040", value: "2014" }, dates)).toThrow("no P577 of 2040");
      expect(() => plan({ ...fix, old: "2041", value: "2014" }, dates)).toThrow("no P577 of 2041");
      expect(() => plan({ ...fix, old: "2001-05", value: "2001-06" }, dates)).toThrow("own source");
    });
  });

  it("refuses to overwrite a qualifier or to guess a statement", () => {
    const fix = { kind: "qualifier", item: "Q1", property: "P179", qualifier: "P1545" } as const;
    expect(() => plan({ ...fix, value: "Q99", text: "4" }, claims)).toThrow("not overwriting");
    expect(() => plan({ ...fix, value: "Q5", text: "1" }, claims)).toThrow("no P179 statement");
  });
});
