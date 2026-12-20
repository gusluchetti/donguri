/**
 * The email about the catalog, every other day: how many titles the updates since the last
 * email wrote, the five best known of them with what changed about each, and whether the site
 * answers.
 *
 * Each update keeps a small summary of what it wrote in its run record (`summarize`); the
 * `report` stage adds up the runs since the last report and mails the result through Resend
 * (https://resend.com/docs/api-reference/emails/send-email). Without RESEND_API_KEY,
 * REPORT_FROM and REPORT_TO the stage does nothing. Removal steps are in
 * docs/outside-services.md.
 */
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns, workPopularity, works } from "~/db/schema";
import { getPublicUrl } from "~/lib/env";
import { chunks } from "./ingest";
import type { Counts } from "./stages";

type Work = typeof works.$inferSelect;
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface MailSettings {
  apiKey: string;
  from: string;
  to: string;
}

export function mailSettings(env: Record<string, string | undefined> = process.env) {
  const [apiKey, from, to] = [env.RESEND_API_KEY, env.REPORT_FROM, env.REPORT_TO].map((value) =>
    value?.trim(),
  );
  return apiKey && from && to ? ({ apiKey, from, to } satisfies MailSettings) : null;
}

/** What the email says changed, and the columns that say so. */
const WATCHED: [string, (keyof Work)[]][] = [
  ["title", ["title", "originalTitle"]],
  ["kind", ["kind", "subkind", "isAnime", "isAdult"]],
  ["description", ["description"]],
  ["release date", ["releaseDate", "releasePrecision"]],
  ["end date", ["endDate", "endPrecision"]],
  ["runtime", ["runtimeMinutes"]],
  ["episodes", ["episodeCount"]],
  ["seasons", ["seasonCount"]],
  ["volumes", ["volumeCount"]],
  ["countries", ["countries"]],
  ["platforms", ["platforms"]],
  ["genres", ["genres"]],
  ["tags", ["tags"]],
  ["age ratings", ["ageRatings"]],
  ["logo", ["logo"]],
  ["Wikipedia pages", ["sitelinks"]],
];
/** A work written again with every watched column as it was: its names, links or credits moved. */
const ELSEWHERE = "names, links or credits";

export function whatChanged(before: Work, after: Work): string[] {
  const moved = WATCHED.filter(([, columns]) =>
    columns.some((column) => JSON.stringify(before[column]) !== JSON.stringify(after[column])),
  ).map(([label]) => label);
  return moved.length > 0 ? moved : [ELSEWHERE];
}

/** The works as they stand, by Wikidata id: read before an update, to compare with after it. */
export async function storedWorks(ids: string[]): Promise<Map<string, Work>> {
  const stored = new Map<string, Work>();
  for (const batch of chunks(ids, 1000)) {
    const rows = await getDb().select().from(works).where(inArray(works.wikidataId, batch));
    for (const row of rows) stored.set(row.wikidataId, row);
  }
  return stored;
}

export interface TopTitle {
  wikidataId: string;
  title: string;
  kind: string;
  year: string | null;
  /** Empty for a title that is new. */
  changes: string[];
  score: number;
}

export interface Changes {
  added: number;
  changed: number;
  byKind: Record<string, number>;
  top: TopTitle[];
}

const kindLabel = (work: Pick<Work, "kind" | "isAnime">): string => {
  if (work.isAnime && work.kind === "tv") return "Anime";
  if (work.kind === "tv") return "TV";
  // The kind is Music; an album is one of its titles.
  if (work.kind === "album") return "Music";
  return work.kind.charAt(0).toUpperCase() + work.kind.slice(1);
};

/** How many of its best-known titles a run keeps, and how many the email shows. */
const TOP = 5;

/** Of these ids, the works an update wrote: those not there before, or stored with a new hash. */
export async function summarize(ids: string[], before: Map<string, Work>): Promise<Changes> {
  const written: { work: Work; score: number | null }[] = [];
  for (const batch of chunks(ids, 1000)) {
    const rows = await getDb()
      .select({ work: works, score: workPopularity.score })
      .from(works)
      .leftJoin(workPopularity, eq(workPopularity.workId, works.id))
      .where(inArray(works.wikidataId, batch));
    for (const row of rows) {
      const was = before.get(row.work.wikidataId);
      if (!was || was.importHash !== row.work.importHash) written.push(row);
    }
  }
  const byKind: Record<string, number> = {};
  for (const { work } of written) byKind[kindLabel(work)] = (byKind[kindLabel(work)] ?? 0) + 1;
  const added = written.filter(({ work }) => !before.has(work.wikidataId)).length;
  const top = written
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.work.sitelinks - a.work.sitelinks)
    .slice(0, TOP)
    .map(({ work, score }) => {
      const was = before.get(work.wikidataId);
      return {
        wikidataId: work.wikidataId,
        title: work.title,
        kind: kindLabel(work),
        year: work.releaseDate?.slice(0, 4) ?? null,
        changes: was ? whatChanged(was, work) : [],
        score: score ?? 0,
      };
    });
  return { added, changed: written.length - added, byKind, top };
}

/** The update and reconcile runs of a stretch of time, added up. */
export function addUp(
  runs: { stage: string; ok: boolean; counts: Record<string, unknown> }[],
): Changes & { updates: number; failed: number; removed: number; total: number | null } {
  const number = (value: unknown) => (typeof value === "number" ? value : 0);
  const sum = { added: 0, changed: 0, removed: 0, updates: 0, failed: 0 };
  const byKind: Record<string, number> = {};
  const titles = new Map<string, TopTitle>();
  let total: number | null = null;
  // Oldest first, so the newest run has the last word on a title and on the total.
  for (const run of runs) {
    if (run.stage === "update") sum.updates += 1;
    if (!run.ok) sum.failed += 1;
    sum.added += number(run.counts.added);
    sum.changed += number(run.counts.changed);
    sum.removed += number(run.counts.removed);
    if (typeof run.counts.worksInDatabase === "number") total = run.counts.worksInDatabase;
    for (const [kind, n] of Object.entries((run.counts.byKind ?? {}) as Record<string, number>)) {
      byKind[kind] = (byKind[kind] ?? 0) + n;
    }
    for (const title of (run.counts.top ?? []) as TopTitle[]) {
      const earlier = titles.get(title.wikidataId);
      // New in one run and edited in the next is still new to whoever reads the email.
      const isNew = title.changes.length === 0 || earlier?.changes.length === 0;
      const changes = isNew ? [] : [...new Set([...(earlier?.changes ?? []), ...title.changes])];
      titles.set(title.wikidataId, { ...title, changes });
    }
  }
  const top = [...titles.values()].sort((a, b) => b.score - a.score).slice(0, TOP);
  return { ...sum, byKind, top, total };
}

export interface Report extends ReturnType<typeof addUp> {
  since: Date;
  /** The version the site answers with; null when it does not answer. */
  siteVersion: string | null;
  databaseBytes: number;
  publicUrl: string;
}

const count = (n: number) => n.toLocaleString("en-US");
const minute = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export function renderReport(report: Report): { subject: string; text: string } {
  const updated = report.added + report.changed;
  const kinds = Object.entries(report.byKind)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, n]) => `${kind} ${count(n)}`)
    .join(", ");
  const top = report.top.flatMap((title, i) => [
    `${i + 1}. ${title.title} (${[title.kind, title.year].filter(Boolean).join(", ")}): ${
      title.changes.length > 0 ? title.changes.join(", ") : "new"
    }`,
    `   ${report.publicUrl}/title/${title.wikidataId}`,
  ]);
  const runs =
    report.updates === 0
      ? `NO catalog update has run since ${minute(report.since)}.`
      : `${count(report.updates)} catalog ${report.updates === 1 ? "update" : "updates"} since ${minute(report.since)}, ${
          report.failed > 0 ? `${count(report.failed)} FAILED` : "all fine"
        }.`;
  const site = report.siteVersion ? `Site up, version ${report.siteVersion}` : "Site NOT answering";
  const lines = [
    runs,
    "",
    `${count(updated)} titles updated: ${count(report.added)} new, ${count(report.changed)} changed. ${count(report.removed)} removed.`,
    ...(kinds ? [kinds] : []),
    ...(report.total === null ? [] : [`${count(report.total)} titles in the catalog.`]),
    ...(top.length > 0 ? ["", "Best known", ...top] : []),
    "",
    `${site}. Database ${(report.databaseBytes / 1024 ** 3).toFixed(1)} GB.`,
  ];
  const trouble = report.failed > 0 || report.updates === 0 || !report.siteVersion;
  return {
    subject: `donguri: ${count(updated)} titles updated${trouble ? ", needs a look" : ""}`,
    text: lines.join("\n"),
  };
}

export async function sendMail(
  settings: MailSettings,
  mail: { subject: string; text: string },
  fetcher: Fetch = fetch,
): Promise<void> {
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: settings.from, to: [settings.to], ...mail }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`Resend answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
}

async function siteVersion(publicUrl: string, fetcher: Fetch): Promise<string | null> {
  try {
    const response = await fetcher(`${publicUrl}/api/health`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const { version } = (await response.json()) as { version?: string };
    return version || "unknown";
  } catch {
    return null;
  }
}

/** With no earlier report, the first one looks back as far as one normally covers. */
const FIRST_REPORT_DAYS = 2;

/**
 * The `report` stage: mail what the runs since the last mailed report did. The run record of
 * this stage is the bookmark, so a report that could not be sent fails the stage and the next
 * one covers its stretch too.
 */
export async function reportStage(
  options: { log: (message: string) => void },
  settings: MailSettings | null = mailSettings(),
  fetcher: Fetch = fetch,
): Promise<Counts> {
  if (!settings) {
    options.log("no RESEND_API_KEY, REPORT_FROM and REPORT_TO: nothing to send");
    return { sent: 0 };
  }
  const db = getDb();
  const [last] = await db
    .select({ startedAt: importRuns.startedAt })
    .from(importRuns)
    .where(
      and(
        eq(importRuns.stage, "report"),
        eq(importRuns.ok, true),
        sql`${importRuns.counts}->>'sent' = '1'`,
      ),
    )
    .orderBy(desc(importRuns.startedAt))
    .limit(1);
  const since = last?.startedAt ?? new Date(Date.now() - FIRST_REPORT_DAYS * 86_400_000);
  const runs = await db
    .select({ stage: importRuns.stage, ok: importRuns.ok, counts: importRuns.counts })
    .from(importRuns)
    .where(and(inArray(importRuns.stage, ["update", "reconcile"]), gt(importRuns.startedAt, since)))
    .orderBy(importRuns.startedAt);
  const publicUrl = getPublicUrl();
  const [version, [{ bytes }]] = await Promise.all([
    siteVersion(publicUrl, fetcher),
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`),
  ]);
  const mail = renderReport({
    ...addUp(runs),
    since,
    siteVersion: version,
    databaseBytes: Number(bytes),
    publicUrl,
  });
  await sendMail(settings, mail, fetcher);
  options.log(`mailed: ${mail.subject}`);
  return { sent: 1, runs: runs.length };
}
