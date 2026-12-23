import { describe, expect, it } from "vitest";
import type { Entry, Work } from "~/db/schema";
import { csvCell, exportCsv, exportFile, exportJson } from "./entries.export";
import { toRecord } from "./entries.pds";

const at = (iso: string) => new Date(iso);
const entry = (over: Partial<Entry> = {}): Entry => ({
  id: "01",
  userId: "u",
  wikidataId: "Q47703",
  status: "complete",
  marks: [],
  rating: 90,
  isFavorite: true,
  times: [
    { done: true },
    { done: true, finishedOn: "2020-01-01" },
    { done: true, finishedOn: "2024-03-02", rating: 90 },
  ],
  note: null,
  noteSpoilers: false,
  notePublic: false,
  episodeProgress: null,
  seen: null,
  completedAt: at("2024-03-02T20:00:00Z"),
  syncedAt: null,
  createdAt: at("2024-03-01T10:00:00Z"),
  loggedAt: at("2024-03-02T20:00:00Z"),
  minutesPlayed: null,
  updatedAt: at("2024-03-02T20:00:00Z"),
  ...over,
});
const work = (over: Partial<Work> = {}) =>
  ({
    wikidataId: "Q47703",
    kind: "movie",
    type: "movie",
    title: "The Godfather",
    ...over,
  }) as Work;

/** The file's lines without the byte-order mark, as cells. */
const table = (csv: string) =>
  csv
    .slice(1)
    .trimEnd()
    .split("\r\n")
    .map((line) => line.split(","));

describe("export", () => {
  it("writes JSON records the same as the ones in the person's own repository", () => {
    const rows = [
      { entry: entry(), work: work() },
      {
        entry: entry({ wikidataId: "Q1", status: "next", rating: null, completedAt: null }),
        work: null,
      },
    ];
    const file = JSON.parse(exportJson(rows, at("2026-12-16T12:00:00Z")));
    expect(file.exportedAt).toBe("2026-12-16T12:00:00.000Z");
    expect(file.collection).toBe("app.donguri.catalog.entry");
    expect(file.records).toEqual(
      rows.map((row) => JSON.parse(JSON.stringify(toRecord(row.entry, row.work)))),
    );
    expect(file.records[0].completedAt).toBe("2024-03-02T20:00:00.000Z");
    // Never done: no such field, not a null.
    expect(file.records[1]).not.toHaveProperty("completedAt");
    expect(file.records[0]).toMatchObject({ mediaRef: "Q47703", title: "The Godfather" });
    // An entry whose title is not in the catalog is still theirs, and still in the file.
    expect(file.records[1].mediaRef).toBe("Q1");
    expect(file.records[1]).not.toHaveProperty("title");
  });

  it("puts notes in the JSON file beside the records, never in them", () => {
    const row = { entry: entry({ note: "Mine", noteSpoilers: true }), work: work() };
    const file = JSON.parse(exportJson([row], at("2026-12-16T12:00:00Z")));
    expect(file.notes).toEqual([
      { mediaRef: "Q47703", text: "Mine", spoilers: true, public: false },
    ]);
    expect(JSON.stringify(file.records)).not.toContain("Mine");
  });

  it("writes one CSV row per entry under a row of names", () => {
    const [names, first, second] = table(
      exportCsv([
        { entry: entry(), work: work() },
        {
          entry: entry({
            wikidataId: "Q2",
            status: "current",
            rating: null,
            isFavorite: false,
            completedAt: null,
            note: "Slow start",
            times: [
              { done: true, episodes: { "1": { "1": "2024-01-01" } } },
              { done: false, episodes: { "1": { "1": "x", "2": "y" } } },
            ],
          }),
          work: work({ kind: "tv", type: "anime", title: "Frieren" }),
        },
      ]),
    );
    expect(names).toEqual([
      "Wikidata ID",
      "Title",
      "Type",
      "Format",
      "Status",
      "Marks",
      "Rating (0 to 100)",
      "Favorite",
      "Times complete",
      "Complete on",
      "Episodes watched",
      "Minutes played",
      "Note",
      "Added (UTC)",
      "First complete (UTC)",
      "Changed (UTC)",
    ]);
    expect(first).toEqual([
      "Q47703",
      "The Godfather",
      "movie",
      "",
      "Complete",
      "",
      "90",
      "yes",
      "3",
      '"2020-01-01',
      ' 2024-03-02"',
      "",
      "",
      "",
      "2024-03-01 10:00:00",
      "2024-03-02 20:00:00",
      "2024-03-02 20:00:00",
    ]);
    // The second time through is the one under way: two episodes in.
    expect(second.slice(0, 13)).toEqual([
      "Q2",
      "Frieren",
      "anime",
      "",
      "Current",
      "",
      "",
      "",
      "1",
      "",
      "2",
      "",
      "Slow start",
    ]);
  });

  it("starts the CSV with a byte-order mark, and names a game's marks as the app does", () => {
    const csv = exportCsv([
      { entry: entry({ marks: ["story", "100%"] }), work: work({ kind: "game", type: "game" }) },
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfe_ff);
    expect(csv).toContain('"Story, 100%"');
  });

  it("quotes what would break a row, and defuses what a spreadsheet would run", () => {
    expect(csvCell("Crouching Tiger, Hidden Dragon")).toBe('"Crouching Tiger, Hidden Dragon"');
    expect(csvCell('The "Burbs"')).toBe('"The ""Burbs"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell('=HYPERLINK("http://example.com","x")')).toBe(
      `"'=HYPERLINK(""http://example.com"",""x"")"`,
    );
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@home")).toBe("'@home");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(null)).toBe("");
  });

  it("names the file after the day and the format", () => {
    const day = at("2026-12-16T23:59:00Z");
    expect(exportFile("csv", [], day)).toMatchObject({
      name: "donguri-catalog-2026-12-16.csv",
      type: "text/csv;charset=utf-8",
    });
    expect(exportFile("json", [], day).name).toBe("donguri-catalog-2026-12-16.json");
  });
});
