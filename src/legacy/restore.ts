/**
 * One-off: bring the accounts and libraries of the first Donguri back from its last database
 * backup (a plain SQL dump). Only `users` and `catalog_entries` are read. The old catalog is
 * not (it is rebuilt from Wikidata), nor are the old sign-in tokens: everyone signs in again
 * and lands on their old account, because the provider's id for them is unchanged.
 *
 * Safe to run twice, and after people have already signed in on the new site: an account
 * that exists is kept and its old entries are added beside the new ones, never over them.
 * Delete this folder and scripts/restore-legacy.ts once production has been restored.
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "~/db";
import {
  entries,
  type IdentityProvider,
  userIdentities,
  users,
  wikidataRedirects,
  works,
} from "~/db/schema";
import { isEntryStatus, parseWatchedEpisodes } from "~/features/entries/entries.data";

type Db = ReturnType<typeof getDb>;
type Row = Record<string, string | null>;

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v" };

/** One line of a COPY block: tab-separated, `\N` for null, backslash escapes. */
export function copyRow(line: string, columns: string[]): Row {
  const fields = line.split("\t");
  return Object.fromEntries(
    columns.map((column, i) => {
      const raw = fields[i];
      if (raw === undefined || raw === "\\N") return [column, null];
      return [column, raw.replace(/\\(.)/g, (_, c: string) => ESCAPES[c] ?? c)];
    }),
  );
}

/** The rows of the named `public` tables in a dump, read line by line. */
export async function readDump(
  lines: AsyncIterable<string>,
  tables: string[],
): Promise<Record<string, Row[]>> {
  const found: Record<string, Row[]> = Object.fromEntries(tables.map((table) => [table, []]));
  let into: Row[] | null = null;
  let columns: string[] = [];
  for await (const line of lines) {
    if (into) {
      if (line === "\\.") into = null;
      else into.push(copyRow(line, columns));
      continue;
    }
    const start = /^COPY public\.(\w+) \((.+)\) FROM stdin;$/.exec(line);
    if (start && tables.includes(start[1])) {
      into = found[start[1]];
      columns = start[2].split(", ").map((name) => name.replace(/"/g, ""));
    }
  }
  return found;
}

export const dumpLines = (path: string) =>
  createInterface({ input: createReadStream(path), crlfDelay: Number.POSITIVE_INFINITY });

/** The dump's timestamps have no zone; the old database ran in UTC. */
const time = (value: string | null) => {
  const parsed = value ? new Date(`${value.replace(" ", "T")}Z`) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
};

const PROVIDERS: Record<string, { provider: IdentityProvider; column: string }> = {
  atproto: { provider: "atproto", column: "did" },
  google: { provider: "google", column: "google_id" },
  github: { provider: "github", column: "github_id" },
};

export interface LegacyUser {
  id: string;
  handle: string;
  avatarUrl: string | null;
  createdAt: Date;
  provider: IdentityProvider;
  subject: string;
  email: string | null;
}

/** An old account, or null when it has no provider id to sign in with again. */
export function legacyUser(row: Row): LegacyUser | null {
  const how = PROVIDERS[row.auth_method ?? ""];
  const subject = how && row[how.column];
  if (!row.id || !row.handle || !subject) return null;
  return {
    id: row.id,
    handle: row.handle,
    avatarUrl: row.avatar_url,
    createdAt: time(row.created_at) ?? new Date(),
    provider: how.provider,
    subject,
    email: row.email,
  };
}

/**
 * Titles the old catalog had under an item that was never the work itself. Wikidata records
 * no merge for these, so they are moved by hand.
 */
const MOVED: Record<string, string> = {
  // "list of Hunter × Hunter episodes" -> Hunter × Hunter, the 1999 series that list is of
  Q2277401: "Q21232458",
};

/** Status names from before the first rename. */
const OLD_STATUS: Record<string, string> = {
  watching: "in_progress",
  plan_to_watch: "planned",
  paused: "on_hold",
};

const whole = (value: string | null) => (value && /^\d+$/.test(value) ? Number(value) : null);

/** An old library row as a new entry (without its user), or null when it cannot be one. */
export function legacyEntry(row: Row) {
  const status = OLD_STATUS[row.status ?? ""] ?? row.status;
  if (!row.user_id || !/^Q\d+$/.test(row.media_wikidata_id ?? "") || !isEntryStatus(status)) {
    return null;
  }
  const rating = whole(row.rating);
  const created = time(row.created_at) ?? new Date();
  let episodes: unknown = null;
  try {
    episodes = row.watched_episodes ? JSON.parse(row.watched_episodes) : null;
  } catch {
    // Not JSON: treated as no episode data.
  }
  return {
    legacyUserId: row.user_id,
    wikidataId: row.media_wikidata_id as string,
    status,
    rating: rating !== null && rating <= 100 ? rating : null,
    isFavorite: row.is_favorite === "t",
    replayCount: whole(row.replay_count) ?? 0,
    watchedOn: /^\d{4}-\d{2}-\d{2}$/.test(row.watched_at ?? "") ? row.watched_at : null,
    watchedEpisodes: parseWatchedEpisodes(episodes),
    episodeProgress: whole(row.episode_progress),
    completedAt: time(row.completed_at),
    syncedAt: time(row.synced_at),
    createdAt: created,
    updatedAt: time(row.updated_at) ?? created,
  };
}

export interface RestoreReport {
  usersInBackup: number;
  usersCreated: number;
  /** Already signed in on the new site: kept as they are, old entries added. */
  usersAlreadyHere: number;
  usersSkipped: number;
  entriesInBackup: number;
  entriesRestored: number;
  /** The account already has an entry for that title; the one here wins. */
  entriesAlreadyHere: number;
  entriesSkipped: number;
  /** Titles Wikidata has since merged into another, or listed by hand: the entry follows. */
  entriesMoved: number;
  /** Stored, and shown once the catalog has the title. */
  entriesNotInCatalogYet: number;
  subscriptionsInBackup: number;
}

export class DryRun extends Error {
  constructor(readonly report: RestoreReport) {
    super("dry run");
  }
}

/**
 * Write the old accounts and entries, all or nothing. With `apply` false everything is done
 * and then undone, so the numbers reported are the real ones.
 */
export async function restore(
  db: Db,
  dump: Record<string, Row[]>,
  apply: boolean,
): Promise<RestoreReport> {
  const report: RestoreReport = {
    usersInBackup: dump.users.length,
    usersCreated: 0,
    usersAlreadyHere: 0,
    usersSkipped: 0,
    entriesInBackup: dump.catalog_entries.length,
    entriesRestored: 0,
    entriesAlreadyHere: 0,
    entriesSkipped: 0,
    entriesMoved: 0,
    entriesNotInCatalogYet: 0,
    subscriptionsInBackup: dump.subscriptions.length,
  };
  if (report.subscriptionsInBackup > 0) {
    throw new Error("The backup has subscriptions, which this restore does not carry over.");
  }

  try {
    await db.transaction(async (tx) => {
      const userIds = new Map<string, string>();
      for (const row of dump.users) {
        const old = legacyUser(row);
        if (!old) {
          report.usersSkipped++;
          continue;
        }
        const [known] = await tx
          .select({ userId: userIdentities.userId })
          .from(userIdentities)
          .where(
            and(eq(userIdentities.provider, old.provider), eq(userIdentities.subject, old.subject)),
          );
        if (known) {
          userIds.set(old.id, known.userId);
          report.usersAlreadyHere++;
          continue;
        }
        await tx.insert(users).values({
          id: old.id,
          handle: old.handle,
          avatarUrl: old.avatarUrl,
          authMethod: old.provider,
          createdAt: old.createdAt,
        });
        await tx.insert(userIdentities).values({
          userId: old.id,
          provider: old.provider,
          subject: old.subject,
          handle: old.handle,
          email: old.email,
          avatarUrl: old.avatarUrl,
          createdAt: old.createdAt,
          lastLoginAt: old.createdAt,
        });
        userIds.set(old.id, old.id);
        report.usersCreated++;
      }

      const mapped = dump.catalog_entries.map(legacyEntry);
      const wanted = [...new Set(mapped.flatMap((entry) => (entry ? [entry.wikidataId] : [])))];
      const merged = new Map(
        wanted.length === 0
          ? []
          : (
              await tx
                .select()
                .from(wikidataRedirects)
                .where(inArray(wikidataRedirects.fromId, wanted))
            ).map((row) => [row.fromId, row.toId]),
      );
      const restored: string[] = [];
      for (const entry of mapped) {
        const userId = entry && userIds.get(entry.legacyUserId);
        if (!entry || !userId) {
          report.entriesSkipped++;
          continue;
        }
        const { legacyUserId: _old, ...values } = entry;
        const wikidataId =
          MOVED[entry.wikidataId] ?? merged.get(entry.wikidataId) ?? entry.wikidataId;
        const written = await tx
          .insert(entries)
          .values({ ...values, userId, wikidataId })
          .onConflictDoNothing({ target: [entries.userId, entries.wikidataId] })
          .returning({ id: entries.id });
        if (written.length === 0) {
          report.entriesAlreadyHere++;
          continue;
        }
        report.entriesRestored++;
        if (wikidataId !== entry.wikidataId) report.entriesMoved++;
        restored.push(wikidataId);
      }

      const inCatalog =
        restored.length === 0
          ? []
          : await tx
              .select({ id: works.wikidataId })
              .from(works)
              .where(inArray(works.wikidataId, restored));
      const have = new Set(inCatalog.map((row) => row.id));
      report.entriesNotInCatalogYet = restored.filter((id) => !have.has(id)).length;

      if (!apply) throw new DryRun(report);
    });
  } catch (err) {
    if (!(err instanceof DryRun)) throw err;
  }
  return report;
}
