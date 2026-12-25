import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { ulid } from "ulid";
import { ENTRY_MARKS, ENTRY_STATUSES, WORK_KINDS, WORK_TYPES } from "./words";

export type { WorkKind, WorkType } from "./words";
export { ENTRY_MARKS, ENTRY_STATUSES, WORK_KINDS, WORK_TYPES };

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  handle: text("handle").notNull(),
  avatarUrl: text("avatar_url"), // from provider profile
  authMethod: text("auth_method", {
    enum: ["atproto", "google", "github"],
  }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  /**
   * The name in the address of their shared card, /u/<name>. Empty until they share it and
   * again when they stop: the card is public only while this is set (features/profile/share.ts).
   */
  shareName: text("share_name").unique(),
  /** When they finished or skipped the welcome. Empty until then: the welcome is shown once. */
  welcomedAt: timestamp("welcomed_at"),
});

export const oauthStates = pgTable("oauth_states", {
  key: text("key").primaryKey(),
  value: text("value").notNull(), // JSON string
  expiresAt: timestamp("expires_at").notNull(),
});

export const oauthSessions = pgTable("oauth_sessions", {
  sub: text("sub").primaryKey(), // DID
  session: text("session").notNull(), // JSON string
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type User = typeof users.$inferSelect;

// ═══ Catalog v2 ═════════════════════════════════════════════════════════════
// Tables are added by the slice that first needs them.

/**
 * A date known only as far as its precision says is stored as a full date, the unknown month or
 * day as 01, with the precision beside it. This check keeps the pair honest: both set or both
 * empty, and nothing but 01 where the precision says "unknown". Read them through
 * lib/partial-date.ts, never the date alone.
 */
const partialDate = (name: string, date: string, precision: string) =>
  check(
    name,
    sql.raw(
      `(${date} is null and ${precision} is null) or (${date} is not null and ${precision} is not null` +
        ` and ${precision} in ('year', 'month', 'day')` +
        ` and (${precision} <> 'year' or extract(month from ${date}) = 1)` +
        ` and (${precision} = 'day' or extract(day from ${date}) = 1))`,
    ),
  );

export const works = pgTable(
  "works",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    wikidataId: text("wikidata_id").notNull().unique(),
    /** How it is tracked: in episodes, in volumes, in one sitting. Never shown. */
    kind: text("kind", { enum: WORK_KINDS }).notNull(),
    /** What people see and filter by: the kind, or "anime" or "manga" for what is one. */
    type: text("type", { enum: WORK_TYPES }).notNull(),
    /** Finer than the type: "ova", "ep", "manhwa", "tv_film", … */
    format: text("format"),
    /** Pornography by type or genre (see ADULT_TYPES); kept out of lists of related titles. */
    isAdult: boolean("is_adult").notNull().default(false),

    title: text("title").notNull(),
    originalTitle: text("original_title"),
    /** ISO 639 code. */
    originalLanguage: text("original_language"),
    description: text("description"),

    /** Unknown month or day is stored as 01; `releasePrecision` says how much is real. */
    releaseDate: date("release_date", { mode: "string" }),
    releasePrecision: text("release_precision", { enum: ["year", "month", "day"] }),
    runtimeMinutes: integer("runtime_minutes"),
    /** Series only: when it ended (`endPrecision` as for the release date), and how many episodes and seasons Wikidata counts. */
    endDate: date("end_date", { mode: "string" }),
    endPrecision: text("end_precision", { enum: ["year", "month", "day"] }),
    episodeCount: integer("episode_count"),
    seasonCount: integer("season_count"),
    /** Comics and light novels: how many volumes Wikidata counts. */
    volumeCount: integer("volume_count"),
    /** ISO 3166-1 alpha-2 codes, in Wikidata's order. */
    countries: text("countries").array().notNull().default(sql`'{}'::text[]`),
    /** Games: canonical platform slugs (see platform-data.ts), in Wikidata's order. */
    platforms: text("platforms").array().notNull().default(sql`'{}'::text[]`),
    /** Genre slugs (see catalog/genres.ts), in Wikidata's order. */
    genres: text("genres").array().notNull().default(sql`'{}'::text[]`),
    /** Theme, style and audience slugs (see catalog/tags.ts), in Wikidata's order. */
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** Games: age ratings as "board:rating" ("esrb:t", "pegi:12"; see catalog/rules.ts). */
    ageRatings: text("age_ratings").array().notNull().default(sql`'{}'::text[]`),
    /** File name of the logo on Wikimedia Commons, where Wikidata names one. */
    logo: text("logo"),

    /** Number of Wikimedia sites with a page about the work; a signal of the popularity score. */
    sitelinks: integer("sitelinks").notNull().default(0),
    wikidataRevision: bigint("wikidata_revision", { mode: "number" }),
    /** Hash of what the importer last wrote, so a re-run can skip works that did not change. */
    importHash: text("import_hash"),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    // The importer reads works best known first (refresh, summaries).
    index("idx_works_sitelinks").on(table.sitelinks.desc(), table.id),
    // Lists of one genre or several, where few of the best-known titles have them.
    index("idx_works_genres").using("gin", table.genres),
    partialDate("works_release_date_precision", "release_date", "release_precision"),
    partialDate("works_end_date_precision", "end_date", "end_precision"),
    check(
      "works_type_valid",
      sql`${table.type} = ${table.kind} or (${table.type} = 'anime' and ${table.kind} in ('tv', 'movie')) or (${table.type} = 'manga' and ${table.kind} = 'comic')`,
    ),
  ],
);

export const workTitles = pgTable(
  "work_titles",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    title: text("title").notNull(),
    isAlias: boolean("is_alias").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.workId, table.language, table.title] })],
);

export const workExternalIds = pgTable(
  "work_external_ids",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    value: text("value").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.source, table.value] }),
    index("idx_work_external_ids_lookup").on(table.source, table.value),
  ],
);

export type Work = typeof works.$inferSelect;

/**
 * Seasons of a series, from Wikidata's season items. Tied to the series by Wikidata id, like
 * library entries, so a season and its series can arrive in either order. Only a minority of
 * series have season items; the rest show their episodes as a single run.
 */
export const seasons = pgTable(
  "seasons",
  {
    wikidataId: text("wikidata_id").primaryKey(),
    seriesWikidataId: text("series_wikidata_id").notNull(),
    number: integer("number").notNull(),
    title: text("title"),
    episodeCount: integer("episode_count"),
    /**
     * How many episode items on Wikidata point at this season. Fills in for seasons that do
     * not state an episode count; written by the `episodes` stage, not by the loader.
     */
    episodeItems: integer("episode_items"),
    /**
     * The season's ids on MyAnimeList, which lists each season as a title of its own: what an
     * import finds it by. Written by the `episodes` stage too.
     */
    malIds: text("mal_ids").array().notNull().default(sql`'{}'::text[]`),
    /** Unknown month or day is stored as 01; `startPrecision` says how much is real. */
    startDate: date("start_date", { mode: "string" }),
    startPrecision: text("start_precision", { enum: ["year", "month", "day"] }),
    importHash: text("import_hash"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_seasons_series").on(table.seriesWikidataId, table.number),
    index("idx_seasons_mal").using("gin", table.malIds),
    partialDate("seasons_start_date_precision", "start_date", "start_precision"),
  ],
);

export type Season = typeof seasons.$inferSelect;

/**
 * The episodes of a season, from Wikidata's episode items: name, number within the season and
 * first air date. Written by the `episodes` stage, a season at a time. Not every season has
 * them, and an episode without a number cannot be placed, so readers skip those.
 */
export const episodes = pgTable(
  "episodes",
  {
    wikidataId: text("wikidata_id").primaryKey(),
    seasonWikidataId: text("season_wikidata_id").notNull(),
    number: integer("number"),
    title: text("title"),
    /** As far as it is known: "2008", "2008-02" or "2008-02-17". */
    airDate: text("air_date"),
  },
  (table) => [index("idx_episodes_season").on(table.seasonWikidataId, table.number)],
);

/**
 * What TVmaze lists for a series, for the many whose episodes Wikidata does not name
 * (catalog/tvmaze.ts). One row a series read, with the moment TVmaze last changed it.
 */
export const tvmazeShows = pgTable("tvmaze_shows", {
  workWikidataId: text("work_wikidata_id").primaryKey(),
  tvmazeId: integer("tvmaze_id").notNull(),
  /** TVmaze's own time of its last change, in seconds: a later one there means read it again. */
  changed: integer("changed").notNull(),
  /**
   * Somebody had logged episodes on Wikidata's single run of this series before TVmaze's seasons
   * arrived. It stays one run for good, so what they logged stays where it is.
   */
  asRun: boolean("as_run").notNull().default(false),
});

/** The numbered episodes of those series; specials have no number there and are left out. */
export const tvmazeEpisodes = pgTable(
  "tvmaze_episodes",
  {
    workWikidataId: text("work_wikidata_id")
      .notNull()
      .references(() => tvmazeShows.workWikidataId, { onDelete: "cascade" }),
    season: integer("season").notNull(),
    number: integer("number").notNull(),
    title: text("title"),
    airDate: text("air_date"),
  },
  (table) => [primaryKey({ columns: [table.workWikidataId, table.season, table.number] })],
);

/**
 * A poster or cover from Wikimedia Commons under an open license, of which donguri keeps its own
 * copy in two sizes (catalog/pictures.ts). What the license asks to be told is kept beside it.
 */
export const workPictures = pgTable("work_pictures", {
  workWikidataId: text("work_wikidata_id").primaryKey(),
  /** Its name on Commons, without "File:". */
  file: text("file").notNull(),
  /** Our copies are called this, then "-s" or "-l" and the ending: made from what is in the file. */
  name: text("name").notNull(),
  ending: text("ending", { enum: ["jpg", "png"] }).notNull(),
  license: text("license").notNull(),
  licenseUrl: text("license_url"),
  author: text("author"),
});

export interface Track {
  disc: number;
  title: string;
  seconds: number | null;
}

/**
 * An album's tracks from MusicBrainz, read the first time somebody opens its page
 * (catalog/musicbrainz.ts). No tracks: none were found, or the read failed on that day.
 */
export const albumTracks = pgTable("album_tracks", {
  workWikidataId: text("work_wikidata_id").primaryKey(),
  tracks: jsonb("tracks").$type<Track[]>().notNull(),
  readAt: timestamp("read_at").notNull().defaultNow(),
});

/**
 * A podcast's episodes, read from the show's own feed (Wikidata has the show, not its episodes).
 * `number` is ours: episodes are counted in the order they came out, and one keeps its number
 * for good, so a log of "episode 212" still means the same episode after the feed drops its
 * oldest ones or renumbers.
 */
export const podcastEpisodes = pgTable(
  "podcast_episodes",
  {
    workWikidataId: text("work_wikidata_id").notNull(),
    /** The feed's own id for the episode; where it gives none, its audio address or its name. */
    guid: text("guid").notNull(),
    number: integer("number").notNull(),
    title: text("title"),
    /** The day it came out: "2024-03-01". */
    publishedOn: text("published_on"),
    durationSeconds: integer("duration_seconds"),
  },
  (table) => [
    primaryKey({ columns: [table.workWikidataId, table.guid] }),
    uniqueIndex("idx_podcast_episodes_number").on(table.workWikidataId, table.number),
  ],
);

/** When a podcast's feed was last read, and what went wrong if it could not be. */
export const podcastFeeds = pgTable("podcast_feeds", {
  workWikidataId: text("work_wikidata_id").primaryKey(),
  fetchedAt: timestamp("fetched_at").notNull().defaultNow(),
  error: text("error"),
});

export const COLLECTION_KINDS = ["series", "franchise", "universe"] as const;

/**
 * Things works belong to: a film series, a game series, a franchise, a fictional universe.
 * Not works, and not trackable. Their aliases often hold the name people actually type
 * ("LotR"), which is why they are kept.
 */
export const collections = pgTable("collections", {
  wikidataId: text("wikidata_id").primaryKey(),
  type: text("type", { enum: COLLECTION_KINDS }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
  sitelinks: integer("sitelinks").notNull().default(0),
  importHash: text("import_hash"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * Which works are in which collection. Written from the work's side and keyed by Wikidata ids,
 * so a work and its collection can arrive in either order; a row whose collection we do not
 * hold (a "100 best films" list, say) is simply never shown.
 */
export const collectionMembers = pgTable(
  "collection_members",
  {
    workWikidataId: text("work_wikidata_id").notNull(),
    collectionWikidataId: text("collection_wikidata_id").notNull(),
    /** Position in the series where Wikidata gives one; otherwise members sort by date. */
    ordinal: integer("ordinal"),
  },
  (table) => [
    primaryKey({ columns: [table.workWikidataId, table.collectionWikidataId] }),
    index("idx_collection_members_collection").on(table.collectionWikidataId),
  ],
);

export const RELATION_KINDS = [
  "follows",
  "followed_by",
  "based_on",
  "adapted_as",
  "expansion_of",
  "spin_off",
] as const;

/**
 * A link from one work to another, stored on the work that states it. `toWikidataId` may be a
 * title not in the catalog yet (a film based on a book); the link shows once it is.
 */
export const workRelations = pgTable(
  "work_relations",
  {
    fromWikidataId: text("from_wikidata_id").notNull(),
    type: text("type", { enum: RELATION_KINDS }).notNull(),
    toWikidataId: text("to_wikidata_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.fromWikidataId, table.type, table.toWikidataId] }),
    index("idx_work_relations_to").on(table.toWikidataId, table.type),
  ],
);

export const ENTITY_ROLES = [
  "director",
  "creator",
  "author",
  "illustrator",
  "performer",
  "label",
  "host",
  "composer",
  "cast",
  "voice",
  "developer",
  "publisher",
  "company",
  "broadcaster",
  "subject",
  "location",
] as const;

/**
 * A person, place, subject or company that works point at: any Wikidata item, known here
 * only by its name. A null name means Wikidata was asked and has none we can show.
 */
export const entities = pgTable(
  "entities",
  {
    wikidataId: text("wikidata_id").primaryKey(),
    name: text("name"),
    /**
     * The name as search reads it (`searchKey`), for somebody whose name finds their works; null
     * for everything else. A name typed with a slip is set right against these.
     */
    searchKey: text("search_key"),
  },
  (table) => [
    index("idx_entities_search_key_trgm").using("gin", table.searchKey.op("gin_trgm_ops")),
  ],
);

/**
 * What a work points at and in which role, stored on the work that states it, in Wikidata's
 * order. The entity may have no row in `entities` yet; the link shows once it is named.
 */
export const workEntities = pgTable(
  "work_entities",
  {
    workWikidataId: text("work_wikidata_id").notNull(),
    role: text("role", { enum: ENTITY_ROLES }).notNull(),
    entityWikidataId: text("entity_wikidata_id").notNull(),
    ordinal: integer("ordinal").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workWikidataId, table.role, table.entityWikidataId] }),
    index("idx_work_entities_entity").on(table.entityWikidataId, table.role),
  ],
);

/** The Wikipedias read for summaries, named as their addresses are: one a language of the app. */
export const SUMMARY_LANGUAGES = ["en", "pt"] as const;
export type SummaryLanguage = (typeof SUMMARY_LANGUAGES)[number];

/**
 * The opening of a work's Wikipedia article in a language (the `summaries` stage). A row means
 * the work has been asked about: `article` is null when that language has none, and `extract` is
 * null when the article gave nothing to show. `fetchedAt` is null until Wikipedia has been
 * asked. The text is Wikipedia's, under CC BY-SA: show it with a link to the article.
 */
export const workSummaries = pgTable(
  "work_summaries",
  {
    wikidataId: text("wikidata_id").notNull(),
    language: text("language", { enum: SUMMARY_LANGUAGES }).notNull().default("en"),
    article: text("article"),
    extract: text("extract"),
    checkedAt: timestamp("checked_at").notNull().defaultNow(),
    fetchedAt: timestamp("fetched_at"),
  },
  (table) => [primaryKey({ columns: [table.wikidataId, table.language] })],
);

/**
 * How well known a work is (see catalog/popularity.ts). One column per outside signal, as the
 * source gives it, and the one `score` made from all of them: 0 to 1, the share of its kind a
 * work outranks. A new signal is a new column here and a line in SIGNALS there.
 *
 * Apart from `works` because these numbers change every week for most works, and a row here is
 * a few bytes where a row there is a page of text. `sitelinks` stays on `works`: it arrives
 * with the rest of the Wikidata item.
 */
export const workPopularity = pgTable(
  "work_popularity",
  {
    workId: text("work_id")
      .primaryKey()
      .references(() => works.id, { onDelete: "cascade" }),
    /** QRank: page views of the work's Wikimedia pages over the past 52 weeks. */
    views: bigint("views", { mode: "number" }).notNull().default(0),
    /** Null until the work is first scored, minutes after it arrives. */
    score: doublePrecision("score"),
    /**
     * The year of the work's release date, copied here by `rescore` so the lists by year can be
     * read from one index, best known first within a year. Null for a work with no date.
     */
    year: smallint("year"),
    /**
     * The work's type, copied here by the loader so a list of one type is read straight off an
     * index, not picked out of every type's titles.
     */
    type: text("type", { enum: WORK_TYPES }).notNull(),
    /**
     * The work's genres, copied here as the type is: a list of one genre passes over every title
     * without it, and does that far quicker in these short rows than in `works`.
     */
    genres: text("genres").array().notNull().default(sql`'{}'::text[]`),
  },
  // These serve listWorkRows, one for each order it offers, for every type together and for one;
  // its "order by" must name the columns as the index does ("desc nulls last") to use them. None
  // holds the work's id, which is long: a tie is sorted as it is read.
  (table) => [
    index("idx_work_popularity_score").on(table.score.desc()),
    index("idx_work_popularity_newest").on(table.year.desc(), table.score.desc()),
    index("idx_work_popularity_oldest").on(table.year, table.score.desc()),
    index("idx_work_popularity_type_score").on(table.type, table.score.desc()),
    index("idx_work_popularity_type_newest").on(table.type, table.year.desc(), table.score.desc()),
    index("idx_work_popularity_type_oldest").on(table.type, table.year, table.score.desc()),
    // Genres few titles have together: all of them are found and sorted.
    index("idx_work_popularity_genres").using("gin", table.genres),
  ],
);

/**
 * IGDB's numbers for a game, filled by the `igdb` catalog stage. Everything IGDB gave us is in
 * this one table, so taking IGDB out is dropping it (docs/outside-services.md). A game IGDB does
 * not know has no row. Never shown or handed on: IGDB's terms do not allow passing its data on.
 */
export const igdbGames = pgTable("igdb_games", {
  workId: text("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  /** How many times people there have put the game on a list: want to play, playing, played. */
  lists: integer("lists").notNull(),
  /** Visits to the game's page there. Recent traffic, so it only breaks ties. */
  visits: integer("visits").notNull(),
});

/**
 * One row per searchable title of a work, already normalized (see `searchKey`). Narrow on
 * purpose: type-ahead reads only this table, then joins the handful of hits back to `works`.
 * `rank` is the work's popularity score as a whole number (see `searchRank`), copied here so
 * results sort without touching another table.
 *
 * `shorthand` rows are not titles: abbreviations ("lotr") and the names of the collections a
 * work is in (see catalog/shorthand.ts). They match only when typed in full, so they are left
 * out of the indexes that serve prefixes and typos.
 */
export const workSearch = pgTable(
  "work_search",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    type: text("type", { enum: WORK_TYPES }).notNull(),
    rank: integer("rank").notNull().default(0),
    shorthand: boolean("shorthand").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.term] }),
    // Prefix matches ("incep%"): a btree with pattern ops, independent of the collation. The
    // rank column lets an exact title ("the") return its best-known works without a sort.
    index("idx_work_search_term").using(
      "btree",
      table.term.op("text_pattern_ops"),
      table.rank.desc(),
    ),
    // Typos and words in the middle of a title.
    index("idx_work_search_trgm")
      .using("gin", table.term.op("gin_trgm_ops"))
      .where(sql`not shorthand`),
    // One to three typed letters match a large share of the table. These let Postgres walk the
    // best-ranked matches in order and stop, instead of sorting all of them.
    index("idx_work_search_first1")
      .on(sql`left(${table.term}, 1)`, table.rank.desc())
      .where(sql`not shorthand`),
    index("idx_work_search_first2")
      .on(sql`left(${table.term}, 2)`, table.rank.desc())
      .where(sql`not shorthand`),
    index("idx_work_search_first3")
      .on(sql`left(${table.term}, 3)`, table.rank.desc())
      .where(sql`not shorthand`),
  ],
);

/**
 * The words of each title after its first, one row per work and word, kept from `work_search`
 * (see `refreshSearchWords`). "rings" finds The Lord of the Rings here by a plain lookup, best
 * known first, where the trigram index would have to open every row that looks like the word.
 * A title's first word needs no row: the prefix step finds it.
 */
export const workSearchWords = pgTable(
  "work_search_words",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    word: text("word").notNull(),
    type: text("type", { enum: WORK_TYPES }).notNull(),
    rank: integer("rank").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.workId, table.word] }),
    index("idx_work_search_words_word").on(table.word, table.rank.desc()),
    // With a type chosen, so a common word in a small type is still read in order.
    index("idx_work_search_words_type").on(table.word, table.type, table.rank.desc()),
  ],
);

/**
 * Items Wikidata merged into another. Library entries follow a merge through this table, and
 * a link to the old id can be sent on to the new one.
 */
export const wikidataRedirects = pgTable(
  "wikidata_redirects",
  {
    fromId: text("from_id").primaryKey(),
    toId: text("to_id").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_wikidata_redirects_to").on(table.toId)],
);

/** One row per importer stage run: what it did, how long it took, whether it failed. */
export const importRuns = pgTable(
  "import_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    stage: text("stage").notNull(),
    startedAt: timestamp("started_at").notNull(),
    durationMs: integer("duration_ms").notNull(),
    ok: boolean("ok").notNull(),
    counts: jsonb("counts").$type<Record<string, unknown>>().notNull(),
    error: text("error"),
  },
  (table) => [index("idx_import_runs_stage").on(table.stage, table.startedAt.desc())],
);

/**
 * What each update of the catalog changed, a field of a title at a time (catalog/changes.ts).
 * Kept for 90 days, for looking back; nothing in the app reads it. A season's and an episode's
 * changes are filed under their series, with `part` saying which ("season 3", "S3E5").
 */
export const catalogChanges = pgTable(
  "catalog_changes",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamp("at").notNull().defaultNow(),
    wikidataId: text("wikidata_id").notNull(),
    part: text("part"),
    field: text("field").notNull(),
    /** For a list, `before` holds only what left it and `after` only what joined it. */
    before: jsonb("before").$type<string | number | boolean | null | string[]>(),
    after: jsonb("after").$type<string | number | boolean | null | string[]>(),
  },
  (table) => [
    index("idx_catalog_changes_at").on(table.at),
    index("idx_catalog_changes_title").on(table.wikidataId, table.at),
  ],
);

// ── Accounts v2 ─────────────────────────────────────────────────────────────

export const IDENTITY_PROVIDERS = ["atproto", "google", "github"] as const;
export type IdentityProvider = (typeof IDENTITY_PROVIDERS)[number];

/**
 * One row per way of signing in. A user may have several; they are only ever joined by an
 * explicit, logged-in action, never by matching email addresses.
 * `subject` is the provider's own stable id: a DID, Google's `sub`, GitHub's numeric id.
 */
export const userIdentities = pgTable(
  "user_identities",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: IDENTITY_PROVIDERS }).notNull(),
    subject: text("subject").notNull(),
    handle: text("handle"),
    email: text("email"),
    avatarUrl: text("avatar_url"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastLoginAt: timestamp("last_login_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_user_identities_subject").on(table.provider, table.subject),
    index("idx_user_identities_user").on(table.userId),
  ],
);

/**
 * Server-side sessions. The cookie holds a random token; `id` is its SHA-256, so a leaked
 * database does not hand out working cookies. Deleting the row signs the browser out.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    identityId: text("identity_id")
      .notNull()
      .references(() => userIdentities.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (table) => [index("idx_sessions_user").on(table.userId)],
);

/** Season number, to episode number, to the day it was watched: "" when the day is not known. */
export type WatchedEpisodes = Record<string, Record<string, string>>;

/**
 * One time through a title. An entry keeps a list of them, oldest first; the last is the one
 * under way, or the latest finished. A day not known is left out.
 */
export interface Time {
  /** Gone through to the end. Only the last time can be open. */
  done: boolean;
  startedOn?: string;
  /** Kept on a time that was opened again, so setting it to done by hand brings the day back. */
  finishedOn?: string;
  /** 0 to 100. The title's rating is the newest of these. */
  rating?: number;
  /** Series and podcasts. Left out means nothing is known; `{}` means none watched. */
  episodes?: WatchedEpisodes;
}

/** What the catalog knows of a title that comes in parts. */
export interface Known {
  seasons: number;
  episodes: number;
  volumes: number;
  /** How many of its first and last day are filled in. */
  dates: number;
}

/**
 * A user's library: one row per user per title. Keyed on the Wikidata QID, which is the
 * stable public id (and the AT Protocol record key), so an entry can exist before, and
 * outlive, the catalog row it points at. Titles and types are read from `works`.
 */
export const entries = pgTable(
  "entries",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    wikidataId: text("wikidata_id").notNull(),
    status: text("status", { enum: ENTRY_STATUSES }).notNull(),
    /** The owner's own; kept once made, whatever the status. Facts about the title are `works.tags`. */
    marks: text("marks", { enum: ENTRY_MARKS }).array().notNull().default(sql`'{}'::text[]`),
    /** 0–100. */
    rating: integer("rating"),
    isFavorite: boolean("is_favorite").notNull().default(false),
    /**
     * Each time through the title, oldest first: its days, its rating, its episodes. Written
     * only through `saveEntry`, which keeps `rating` the newest rating in here.
     */
    times: jsonb("times").$type<Time[]>().notNull().default(sql`'[]'::jsonb`),
    /**
     * A private note. `notePublic` puts it, as a review, in the person's own AT Protocol
     * account, where anyone can read it; it never goes there otherwise. Null is a title that
     * never had one, "" one whose note was removed (see `syncReviewsWithPds`).
     */
    note: text("note"),
    noteSpoilers: boolean("note_spoilers").notNull().default(false),
    notePublic: boolean("note_public").notNull().default(false),
    /** Comics, manga and light novels: how many volumes in. */
    episodeProgress: integer("episode_progress"),
    /** Games: how long it was played, as the service it was imported from says. */
    minutesPlayed: integer("minutes_played"),
    /**
     * What the catalog knew of the title when its owner last opened its page; more since then is
     * news (entries.news.ts). Null for a kind that is not followed.
     */
    seen: jsonb("seen").$type<Known>(),
    /**
     * When its owner last did something with the title. `updatedAt` is when the row was written:
     * an import writes it today, about days long past. Null when nobody knows.
     */
    loggedAt: timestamp("logged_at").defaultNow(),
    /** When the entry first became "done"; kept while it is gone through again. */
    completedAt: timestamp("completed_at"),
    /** AT Protocol users: when this row was last written to their PDS. Null = not yet. */
    syncedAt: timestamp("synced_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_entries_user_work").on(table.userId, table.wikidataId),
    index("idx_entries_user_updated").on(table.userId, table.updatedAt.desc()),
    index("idx_entries_work").on(table.wikidataId),
    check("entries_status_valid", sql`${table.status} IN ('next', 'current', 'done', 'archive')`),
    check(
      "entries_marks_valid",
      sql`${table.marks} <@ ARRAY[${sql.raw(ENTRY_MARKS.map((mark) => `'${mark}'`).join(", "))}]::text[]`,
    ),
  ],
);

/**
 * The days on which a person changed their catalog, in their own time zone, with how many
 * changes: for the streak and the year's grid (features/activity). Not which titles.
 */
export const activityDays = pgTable(
  "activity_days",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    changes: integer("changes").notNull().default(1),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

/**
 * The last file a person brought in from elsewhere (features/import), so it can be undone: each
 * title it touched, with the entry as it was before, or null for one it added.
 */
export const lastImports = pgTable("last_imports", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  /** Also the `updated_at` of every entry it wrote: one changed since is left alone. */
  madeAt: timestamp("made_at").notNull(),
  changes: jsonb("changes").$type<{ id: string; before: ImportedOver | null }[]>().notNull(),
});

/** What an import can change on an entry that was there. */
export interface ImportedOver {
  rating: number | null;
  times: Time[];
  note: string | null;
  completedAt: string | null;
  /** Not there in an import made before these were kept. */
  loggedAt?: string | null;
  minutesPlayed?: number | null;
}

/**
 * What people bought of donguri Plus, as Creem tells it (features/plus/creem.ts): one row for a
 * subscription, or for a checkout paid once. No card, name or address is here. Taking Creem out
 * is dropping this table.
 */
export const creemPurchases = pgTable(
  "creem_purchases",
  {
    /** Creem's id of the subscription or the checkout. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    customerId: text("customer_id").notNull(),
    plan: text("plan", { enum: ["yearly", "monthly", "lifetime"] }).notNull(),
    /** Null for a plan paid once. */
    paidUntil: timestamp("paid_until"),
    /** Canceled, and over once `paid_until` passes. */
    ending: boolean("ending").notNull().default(false),
    /** Over: canceled for good, or the money went back. */
    ended: boolean("ended").notNull().default(false),
    /** When the newest message about it was sent, so an older one changes nothing. */
    eventAt: timestamp("event_at").notNull(),
  },
  (table) => [index("idx_creem_purchases_user").on(table.userId)],
);

export type Entry = typeof entries.$inferSelect;
