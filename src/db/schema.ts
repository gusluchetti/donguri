import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { ulid } from "ulid";
import type { RunWatchedEpisodes, WatchedEpisodes } from "~/features/media/media-types";

export const media = pgTable(
  "media",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    wikidataId: text("wikidata_id").notNull().unique(),
    mediaType: text("media_type", {
      enum: ["movie", "tv_series", "game"],
    }).notNull(),
    animationOrigin: text("animation_origin"), // nullable: null | "anime" | "donghua" | ...

    // Titles & Description
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    originalLanguage: text("original_language"),
    description: text("description"),

    // Dates
    startYear: integer("start_year"),
    endYear: integer("end_year"),

    // Video media fields (NULL for games)
    runtimeMinutes: integer("runtime_minutes"),
    seasonCount: integer("season_count"),
    episodeCount: integer("episode_count"),

    // Popularity
    sitelinksCount: integer("sitelinks_count").default(0),
    qrankPct: numeric("qrank_pct", { precision: 5, scale: 2 }),
    sitelinksPct: numeric("sitelinks_pct", { precision: 5, scale: 2 }),
    popularityScore: numeric("popularity_score", { precision: 5, scale: 2 }).generatedAlwaysAs(
      sql`CASE WHEN qrank_pct IS NOT NULL THEN 0.6 * qrank_pct + 0.4 * COALESCE(sitelinks_pct, 100) ELSE COALESCE(sitelinks_pct, 100) END`,
    ),

    // Country
    countryOfOrigin: text("country_of_origin"),

    // External IDs
    imdbId: text("imdb_id"),
    tmdbId: text("tmdb_id"),
    malId: text("mal_id"),
    anilistId: text("anilist_id"),
    anidbId: text("anidb_id"),
    igdbId: text("igdb_id"),
    annId: text("ann_id"),
    tvdbId: text("tvdb_id"),
    tvmazeId: text("tvmaze_id"),

    // Media image
    posterUrl: text("poster_url"),

    // Normalized search column
    searchTitle: text("search_title"),

    // Raw aliases (pipe-delimited, e.g. "CS2|Counter Strike 2")
    aliases: text("aliases"),

    // Timestamps
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => [
    index("idx_media_type").on(table.mediaType),
    index("idx_media_animation_origin").on(table.animationOrigin),
    index("idx_media_sitelinks").on(table.sitelinksCount),
    index("idx_media_start_year").on(table.startYear),
    index("idx_media_imdb").on(table.imdbId),
    index("idx_media_mal").on(table.malId),
    index("idx_media_igdb").on(table.igdbId),
    index("idx_media_tmdb").on(table.tmdbId),
    index("idx_media_tvmaze").on(table.tvmazeId),
    index("idx_media_popularity").on(table.popularityScore),
  ],
);

export const canonicalGenres = pgTable("canonical_genres", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  sortOrder: integer("sort_order").default(0),
});

export const genreMappings = pgTable(
  "genre_mappings",
  {
    wikidataId: text("wikidata_id").notNull(),
    canonicalGenreId: text("canonical_genre_id")
      .notNull()
      .references(() => canonicalGenres.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["manual", "p279_auto"] })
      .notNull()
      .default("manual"),
  },
  (table) => [
    primaryKey({ columns: [table.wikidataId, table.canonicalGenreId] }),
    index("idx_genre_mappings_wikidata").on(table.wikidataId),
  ],
);

export const mediaGenres = pgTable(
  "media_genres",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    canonicalGenreId: text("canonical_genre_id")
      .notNull()
      .references(() => canonicalGenres.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.mediaId, table.canonicalGenreId] })],
);

export const canonicalPlatforms = pgTable("canonical_platforms", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  sortOrder: integer("sort_order").default(0),
});

export const platformMappings = pgTable(
  "platform_mappings",
  {
    wikidataId: text("wikidata_id").notNull(),
    canonicalPlatformId: text("canonical_platform_id")
      .notNull()
      .references(() => canonicalPlatforms.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["manual"] })
      .notNull()
      .default("manual"),
  },
  (table) => [
    primaryKey({ columns: [table.wikidataId, table.canonicalPlatformId] }),
    index("idx_platform_mappings_wikidata").on(table.wikidataId),
  ],
);

export const mediaPlatforms = pgTable(
  "media_platforms",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    canonicalPlatformId: text("canonical_platform_id")
      .notNull()
      .references(() => canonicalPlatforms.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.mediaId, table.canonicalPlatformId] })],
);

export const subscriptions = pgTable("subscriptions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  userId: text("user_id").notNull().unique(),
  tier: text("tier", { enum: ["ranger_pass"] }).notNull(),
  status: text("status", {
    enum: ["active", "canceled", "past_due", "paused", "expired", "lifetime"],
  }).notNull(),
  provider: text("provider").notNull(),
  providerCustomerId: text("provider_customer_id"),
  providerSubscriptionId: text("provider_subscription_id"),
  providerOrderId: text("provider_order_id"),
  providerPriceId: text("provider_price_id"),
  plan: text("plan", { enum: ["monthly", "annual", "lifetime"] }).notNull(),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  canceledAt: timestamp("canceled_at"),
  pppRegion: text("ppp_region"),
  pppDiscountApplied: boolean("ppp_discount_applied").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  did: text("did").unique(), // nullable — only set for AT Protocol users
  googleId: text("google_id").unique(), // nullable — Google `sub` claim
  githubId: text("github_id").unique(), // nullable — GitHub user ID
  handle: text("handle").notNull(),
  email: text("email"), // from provider profile
  avatarUrl: text("avatar_url"), // from provider profile
  authMethod: text("auth_method", {
    enum: ["atproto", "google", "github"],
  }).notNull(),
  subscriptionId: text("subscription_id").references(() => subscriptions.id),
  createdAt: timestamp("created_at").defaultNow(),
});

export const catalogEntries = pgTable(
  "catalog_entries",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mediaWikidataId: text("media_wikidata_id").notNull(),
    mediaTitle: text("media_title"),
    mediaType: text("media_type", {
      enum: ["movie", "tv_series", "game"],
    }),
    animationOrigin: text("animation_origin"),
    status: text("status", {
      enum: ["planned", "in_progress", "on_hold", "completed", "dropped", "mastered"],
    }),
    rating: integer("rating"),

    episodeProgress: integer("episode_progress"),
    isFavorite: boolean("is_favorite").default(false).notNull(),
    replayCount: integer("replay_count").default(0).notNull(),
    completedAt: timestamp("completed_at"),
    watchedEpisodes: jsonb("watched_episodes").$type<WatchedEpisodes | RunWatchedEpisodes>(),
    watchedAt: text("watched_at"), // user-editable ISO date, distinct from system completedAt
    rkey: text("rkey"), // nullable — only set for AT Protocol users
    syncedAt: timestamp("synced_at"), // nullable — last PDS sync time
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => [
    index("idx_catalog_entries_user").on(table.userId),
    index("idx_catalog_entries_media").on(table.mediaWikidataId),
    uniqueIndex("idx_catalog_entries_user_media").on(table.userId, table.mediaWikidataId),
  ],
);

export const seasons = pgTable(
  "seasons",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    seasonNumber: integer("season_number").notNull(),
    episodeCount: integer("episode_count"),
    title: text("title"),
    dataSource: text("data_source", { enum: ["wikidata", "tvmaze", "anime_offline_db"] }).notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_seasons_media_number").on(table.mediaId, table.seasonNumber),
    index("idx_seasons_media").on(table.mediaId),
  ],
);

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

export const importProgress = pgTable("import_progress", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => ulid()),
  sourceFile: text("source_file"),
  entitiesProcessed: integer("entities_processed").default(0),
  entitiesImported: integer("entities_imported").default(0),
  lastEntityId: text("last_entity_id"),
  status: text("status", {
    enum: ["running", "completed", "failed"],
  }),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

export const mediaRelations = relations(media, ({ many }) => ({
  mediaGenres: many(mediaGenres),
  mediaPlatforms: many(mediaPlatforms),
  seasons: many(seasons),
}));

export const mediaGenresRelations = relations(mediaGenres, ({ one }) => ({
  media: one(media, { fields: [mediaGenres.mediaId], references: [media.id] }),
  canonicalGenre: one(canonicalGenres, {
    fields: [mediaGenres.canonicalGenreId],
    references: [canonicalGenres.id],
  }),
}));

export const canonicalGenresRelations = relations(canonicalGenres, ({ one, many }) => ({
  parent: one(canonicalGenres, {
    fields: [canonicalGenres.parentId],
    references: [canonicalGenres.id],
    relationName: "parentChild",
  }),
  children: many(canonicalGenres, { relationName: "parentChild" }),
  mappings: many(genreMappings),
}));

export const genreMappingsRelations = relations(genreMappings, ({ one }) => ({
  canonicalGenre: one(canonicalGenres, {
    fields: [genreMappings.canonicalGenreId],
    references: [canonicalGenres.id],
  }),
}));

export const mediaPlatformsRelations = relations(mediaPlatforms, ({ one }) => ({
  media: one(media, {
    fields: [mediaPlatforms.mediaId],
    references: [media.id],
  }),
  canonicalPlatform: one(canonicalPlatforms, {
    fields: [mediaPlatforms.canonicalPlatformId],
    references: [canonicalPlatforms.id],
  }),
}));

export const canonicalPlatformsRelations = relations(canonicalPlatforms, ({ one, many }) => ({
  parent: one(canonicalPlatforms, {
    fields: [canonicalPlatforms.parentId],
    references: [canonicalPlatforms.id],
    relationName: "parentChild",
  }),
  children: many(canonicalPlatforms, { relationName: "parentChild" }),
  mappings: many(platformMappings),
}));

export const platformMappingsRelations = relations(platformMappings, ({ one }) => ({
  canonicalPlatform: one(canonicalPlatforms, {
    fields: [platformMappings.canonicalPlatformId],
    references: [canonicalPlatforms.id],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  catalogEntries: many(catalogEntries),
  subscription: one(subscriptions, {
    fields: [users.subscriptionId],
    references: [subscriptions.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, { fields: [subscriptions.userId], references: [users.id] }),
}));

export const catalogEntriesRelations = relations(catalogEntries, ({ one }) => ({
  user: one(users, {
    fields: [catalogEntries.userId],
    references: [users.id],
  }),
}));

export const seasonsRelations = relations(seasons, ({ one }) => ({
  media: one(media, {
    fields: [seasons.mediaId],
    references: [media.id],
  }),
}));

export type Media = typeof media.$inferSelect;
export type NewMedia = typeof media.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type CatalogEntry = typeof catalogEntries.$inferSelect;
export type NewCatalogEntry = typeof catalogEntries.$inferInsert;
export type ImportProgress = typeof importProgress.$inferSelect;
export type Season = typeof seasons.$inferSelect;
export type NewSeason = typeof seasons.$inferInsert;
export type CanonicalGenre = typeof canonicalGenres.$inferSelect;
export type GenreMapping = typeof genreMappings.$inferSelect;
export type CanonicalPlatform = typeof canonicalPlatforms.$inferSelect;
export type PlatformMapping = typeof platformMappings.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;

// ═══ Catalog v2 ═════════════════════════════════════════════════════════════
// Replaces `media` one kind at a time. Tables are added by the slice that first needs them.

export const WORK_KINDS = ["movie"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export const works = pgTable(
  "works",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => ulid()),
    wikidataId: text("wikidata_id").notNull().unique(),
    kind: text("kind", { enum: WORK_KINDS }).notNull(),
    /** Finer type within the kind: "short", "tv_film", … */
    subkind: text("subkind"),
    isAnime: boolean("is_anime").notNull().default(false),

    title: text("title").notNull(),
    originalTitle: text("original_title"),
    /** ISO 639 code. */
    originalLanguage: text("original_language"),
    description: text("description"),

    /** Unknown month or day is stored as 01; `releasePrecision` says how much is real. */
    releaseDate: date("release_date", { mode: "string" }),
    releasePrecision: text("release_precision", { enum: ["year", "month", "day"] }),
    runtimeMinutes: integer("runtime_minutes"),
    /** ISO 3166-1 alpha-2 codes, in Wikidata's order. */
    countries: text("countries").array().notNull().default(sql`'{}'::text[]`),

    /** Number of Wikipedia editions with an article; the stand-in ordering until scores exist. */
    sitelinks: integer("sitelinks").notNull().default(0),
    wikidataRevision: bigint("wikidata_revision", { mode: "number" }),

    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_works_kind_sitelinks").on(table.kind, table.sitelinks.desc(), table.id)],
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
 * One row per searchable title of a work, already normalised (see `searchKey`). Narrow on
 * purpose: type-ahead reads only this table, then joins the handful of hits back to `works`.
 * `rank` is a copy of the work's ordering value so results sort without touching `works`.
 */
export const workSearch = pgTable(
  "work_search",
  {
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    kind: text("kind", { enum: WORK_KINDS }).notNull(),
    isAnime: boolean("is_anime").notNull().default(false),
    rank: integer("rank").notNull().default(0),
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
    index("idx_work_search_trgm").using("gin", table.term.op("gin_trgm_ops")),
    // One to three typed letters match a large share of the table. These let Postgres walk the
    // best-ranked matches in order and stop, instead of sorting all of them.
    index("idx_work_search_first1").on(sql`left(${table.term}, 1)`, table.rank.desc()),
    index("idx_work_search_first2").on(sql`left(${table.term}, 2)`, table.rank.desc()),
    index("idx_work_search_first3").on(sql`left(${table.term}, 3)`, table.rank.desc()),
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

export const ENTRY_STATUSES = [
  "planned",
  "in_progress",
  "on_hold",
  "completed",
  "dropped",
  "mastered",
] as const;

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
    /** 0–100. */
    rating: integer("rating"),
    isFavorite: boolean("is_favorite").notNull().default(false),
    replayCount: integer("replay_count").notNull().default(0),
    /** The day the user says they watched it. */
    watchedOn: date("watched_on"),
    /** When the entry first became "completed". */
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
  ],
);

export type UserIdentity = typeof userIdentities.$inferSelect;
export type Entry = typeof entries.$inferSelect;
