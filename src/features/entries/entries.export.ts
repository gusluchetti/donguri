/**
 * A person's entries as a file to keep (Settings, "Your data").
 *
 *   JSON  every entry as the record the AT Protocol side holds (`toRecord` in entries.pds.ts),
 *         so the file reads the same as what is in the person's own repository
 *   CSV   one row per entry, for a spreadsheet
 *
 * Both hold the same things, notes included, which the records do not (a note is private). An entry whose title is not in the catalog (yet) is in the file
 * too, without a title: it is still theirs.
 */

import type { Entry, Work } from "~/db/schema";
import type { EntryMark, EntryStatus } from "~/db/words";
import { COLLECTION, toRecord } from "./entries.pds";
import { countWatchedEpisodes, currentEpisodes, timesDone } from "./entries.tracking";

export const EXPORT_FORMATS = ["csv", "json"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportRow {
  entry: Entry;
  work: Work | null;
}

export interface ExportFile {
  name: string;
  type: string;
  text: string;
}

export function exportJson(rows: ExportRow[], at: Date): string {
  const file = {
    exportedAt: at.toISOString(),
    collection: COLLECTION,
    records: rows.map(({ entry, work }) => toRecord(entry, work)),
    notes: rows.flatMap(({ entry }) =>
      entry.note
        ? {
            mediaRef: entry.wikidataId,
            text: entry.note,
            spoilers: entry.noteSpoilers,
            public: entry.notePublic,
          }
        : [],
    ),
    played: rows.flatMap(({ entry }) =>
      entry.minutesPlayed ? { mediaRef: entry.wikidataId, minutes: entry.minutesPlayed } : [],
    ),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * One cell. Text with a comma, a quote or a line break goes between quotes. Text that starts
 * like a formula gets a leading apostrophe: titles come from Wikidata, which anyone can edit,
 * and a spreadsheet would otherwise run "=HYPERLINK(...)" when the file is opened.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** "2024-03-02 20:00:00": a moment in UTC, in the form spreadsheets read as a date. */
const moment = (date: Date): string => date.toISOString().slice(0, 19).replace("T", " ");

/** How many episodes in: the current time through where episodes are kept, else the count. */
function episodesWatched({ entry }: ExportRow): number | null {
  return entry.times.at(-1)?.episodes
    ? countWatchedEpisodes(currentEpisodes(entry.times))
    : entry.episodeProgress;
}

/** The file says the same in every language, so what reads it needs to know one. */
const STATUS_WORDS: Record<EntryStatus, string> = {
  current: "Current",
  next: "Next",
  complete: "Complete",
  archive: "Archive",
};
const MARK_WORDS: Record<EntryMark, string> = {
  story: "Story",
  "100%": "100%",
  theater: "Theater",
  dub: "Dub",
  audiobook: "Audiobook",
  concert: "Seen live",
  vinyl: "Vinyl",
};

const COLUMNS: [string, (row: ExportRow) => string | number | null][] = [
  ["Wikidata ID", ({ entry }) => entry.wikidataId],
  ["Title", ({ work }) => work?.title ?? null],
  ["Type", ({ work }) => work?.type ?? null],
  ["Format", ({ work }) => work?.format ?? null],
  ["Status", ({ entry }) => STATUS_WORDS[entry.status]],
  ["Marks", ({ entry }) => entry.marks.map((mark) => MARK_WORDS[mark]).join(", ") || null],
  ["Rating (0 to 100)", ({ entry }) => entry.rating],
  ["Favorite", ({ entry }) => (entry.isFavorite ? "yes" : null)],
  ["Times complete", ({ entry }) => timesDone(entry.times) || null],
  [
    "Complete on",
    ({ entry }) => entry.times.flatMap((t) => (t.done && t.finishedOn) || []).join(", ") || null,
  ],
  ["Episodes watched", episodesWatched],
  ["Minutes played", ({ entry }) => entry.minutesPlayed],
  ["Note", ({ entry }) => entry.note || null],
  ["Added (UTC)", ({ entry }) => moment(entry.createdAt)],
  ["First complete (UTC)", ({ entry }) => (entry.completedAt ? moment(entry.completedAt) : null)],
  ["Changed (UTC)", ({ entry }) => moment(entry.updatedAt)],
];

/** With a byte-order mark, so Excel reads accents and other scripts as UTF-8. */
export function exportCsv(rows: ExportRow[]): string {
  const lines = [
    COLUMNS.map(([name]) => csvCell(name)).join(","),
    ...rows.map((row) => COLUMNS.map(([, read]) => csvCell(read(row))).join(",")),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function exportFile(format: ExportFormat, rows: ExportRow[], at: Date): ExportFile {
  const name = `donguri-catalog-${at.toISOString().slice(0, 10)}.${format}`;
  return format === "json"
    ? { name, type: "application/json", text: exportJson(rows, at) }
    : { name, type: "text/csv;charset=utf-8", text: exportCsv(rows) };
}
