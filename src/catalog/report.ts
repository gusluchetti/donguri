/**
 * The email about the catalog, every other day: the ten best-known titles the updates since the
 * last email changed, with what changed about each. Runs that failed, and a site that does not
 * answer, are told above them.
 *
 * What changed is read from the change log (changes.ts). The `report` stage mails it through
 * Resend (https://resend.com/docs/api-reference/emails/send-email). Without RESEND_API_KEY,
 * REPORT_FROM and REPORT_TO the stage does nothing. Removal steps are in
 * docs/outside-services.md.
 */
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { getDb } from "~/db";
import { importRuns } from "~/db/schema";
import { getPublicUrl } from "~/lib/env";
import { type ChangedTitle, changedTitles, countChangedTitles, describeChanges } from "./changes";
import type { Counts } from "./stages";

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

type Run = Pick<typeof importRuns.$inferSelect, "stage" | "startedAt" | "ok" | "counts" | "error">;

export interface Failure {
  stage: string;
  at: Date;
  reason: string;
  /** When a later run did this one's work too; null while none has. */
  caughtUp: Date | null;
}

/**
 * A good update starts where the last good one ended, so it covers any that failed in between;
 * one run with --limit covers only a part, and records no `until`. A reconcile always checks
 * everything.
 */
const catchesUp = (run: Run, failed: Run) =>
  run.ok &&
  run.stage === failed.stage &&
  run.startedAt > failed.startedAt &&
  (run.stage !== "update" || typeof run.counts.until === "string");

/** The runs that failed, and which of them a later one made up for. */
export const failuresOf = (runs: Run[]): Failure[] =>
  runs
    .filter((run) => !run.ok)
    .map((run) => ({
      stage: run.stage,
      at: run.startedAt,
      reason: run.error ?? "no reason recorded",
      caughtUp: runs.find((later) => catchesUp(later, run))?.startedAt ?? null,
    }));

export interface Report {
  since: Date;
  updates: number;
  failures: Failure[];
  /** How many titles changed, and the best known of them. */
  changed: number;
  top: ChangedTitle[];
  siteUp: boolean;
  publicUrl: string;
}

/** How many titles the email shows, and how many lines each may take. */
const TOP = 10;
const LINES = 4;

const typeLabel = (type: string): string => {
  if (type === "tv") return "TV";
  // The type is Music; an album is one of its titles.
  if (type === "album") return "Music";
  return type.charAt(0).toUpperCase() + type.slice(1);
};

const count = (n: number) => n.toLocaleString("en-US");
const minute = (date: Date) => `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = (date: Date) => date.toISOString().slice(11, 16);

/** "Update failed Dec 22 17:15 UTC: Wikidata cut its answer short. Caught up at 21:34." */
function failureLine({ stage, at, reason, caughtUp }: Failure): string {
  const name = stage.charAt(0).toUpperCase() + stage.slice(1);
  const why = reason.split("\n")[0].slice(0, 200).replace(/\.$/, "");
  const sameDay = caughtUp && DAY.format(caughtUp) === DAY.format(at);
  const end = caughtUp
    ? `Caught up ${sameDay ? "at" : DAY.format(caughtUp)} ${clock(caughtUp)}.`
    : "Not caught up yet.";
  return `${name} failed ${DAY.format(at)} ${clock(at)} UTC: ${why}. ${end}`;
}

/** The best-known titles that changed; anything else only when it went wrong. */
export function renderReport(report: Report): { subject: string; text: string } {
  const problems = [
    ...(report.updates === 0 ? [`NO catalog update has run since ${minute(report.since)}.`] : []),
    ...report.failures.map(failureLine),
    ...(report.siteUp ? [] : ["Site NOT answering."]),
  ];
  const titles = report.top.map(({ title, type, year, wikidataId, changes }, i) =>
    [
      `${i + 1}. ${title} (${[typeLabel(type), year].filter(Boolean).join(", ")})`,
      ...describeChanges(changes, LINES).map((line) => `   ${line}`),
      `   ${report.publicUrl}/title/${wikidataId}`,
    ].join("\n"),
  );
  const trouble =
    report.updates === 0 || !report.siteUp || report.failures.some((failure) => !failure.caughtUp);
  return {
    subject: `donguri: ${count(report.changed)} titles updated${trouble ? ", needs a look" : ""}`,
    text: [
      ...(problems.length > 0 ? [problems.join("\n")] : []),
      ...(titles.length > 0 ? titles : ["No titles changed."]),
    ].join("\n\n"),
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

async function siteAnswers(publicUrl: string, fetcher: Fetch): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(10_000);
    return (await fetcher(`${publicUrl}/api/health`, { signal })).ok;
  } catch {
    return false;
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
    .select({
      stage: importRuns.stage,
      startedAt: importRuns.startedAt,
      ok: importRuns.ok,
      counts: importRuns.counts,
      error: importRuns.error,
    })
    .from(importRuns)
    .where(and(inArray(importRuns.stage, ["update", "reconcile"]), gt(importRuns.startedAt, since)))
    .orderBy(importRuns.startedAt);
  const publicUrl = getPublicUrl();
  const [siteUp, changed, top] = await Promise.all([
    siteAnswers(publicUrl, fetcher),
    countChangedTitles(since),
    changedTitles(since, TOP),
  ]);
  const mail = renderReport({
    since,
    updates: runs.filter((run) => run.stage === "update").length,
    failures: failuresOf(runs),
    changed,
    top,
    siteUp,
    publicUrl,
  });
  await sendMail(settings, mail, fetcher);
  options.log(`mailed: ${mail.subject}`);
  return { sent: 1, runs: runs.length };
}
