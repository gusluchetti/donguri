/**
 * Classification rules, one entry per kind. Adding a kind means adding an entry here (and its
 * fixtures), not new branching in the classifier. Rules are tried in order and the first that
 * accepts an entity wins, so a film that is also typed as a series is a film unless it has
 * episodes.
 */

export type Kind = "movie" | "tv" | "game";

type Traits = { subkind?: string; anime?: boolean };

export interface KindRule {
  kind: Kind;
  /** An entity needs at least one of these P31 values to be considered. */
  accept: Record<string, Traits>;
  /**
   * P31 values accepted only when nothing says the entity is episodic. Wikidata's generic
   * "anime" type covers both films and series.
   */
  acceptIfNotEpisodic: Record<string, Traits>;
  /** P31 values that reject the entity outright, with the reason recorded. */
  exclude: Record<string, string>;
  /** P31 values that reject the entity when it also has episodes or seasons. */
  episodicTypes: string[];
  /** External ID properties stored for this kind, as source name -> property. */
  externalIds: Record<string, string>;
  /** Sources whose presence marks a work as anime even when its P31 doesn't say so. */
  animeSources: string[];
  /** Whether works of this kind run over time and are counted in episodes and seasons. */
  episodic: boolean;
}

const ANIME_IDS = { mal: "P4086", anilist: "P8729", anidb: "P5646", ann: "P1985" };
const ANIME_SOURCES = Object.keys(ANIME_IDS);

export const MOVIE: KindRule = {
  kind: "movie",
  accept: {
    Q11424: {}, // film
    Q202866: {}, // animated film
    Q506240: { subkind: "tv_film" }, // television film
    Q20650540: { anime: true }, // anime film
    Q24862: { subkind: "short" }, // short film
    Q17517379: { subkind: "short" }, // animated short film
  },
  acceptIfNotEpisodic: {
    Q1107: { anime: true }, // anime (generic)
  },
  exclude: {
    Q24856: "film_series",
    Q1260632: "media_franchise",
  },
  episodicTypes: [
    "Q5398426", // television series
    "Q117467246", // animated television series
    "Q63952888", // anime television series
    "Q11086742", // anime television series (alt)
    "Q220898", // OVA
    "Q1047299", // ONA
  ],
  externalIds: { imdb: "P345", tmdb_movie: "P4947", ...ANIME_IDS },
  animeSources: ANIME_SOURCES,
  episodic: false,
};

/**
 * Series, and Wikidata's broader "television program" (talk shows, news, game shows), which
 * also runs in seasons and episodes; those are marked with a subkind so they can be told apart.
 */
export const TV: KindRule = {
  kind: "tv",
  accept: {
    Q5398426: {}, // television series
    Q117467246: {}, // animated television series
    Q581714: {}, // animated series
    Q63952888: { anime: true }, // anime television series
    Q11086742: { anime: true }, // anime television series (alt)
    Q1107: { anime: true }, // anime (generic); the movie rule has already taken the films
    Q1259759: { subkind: "miniseries" },
    Q526877: { subkind: "web" }, // web series
    Q117467240: { subkind: "web" }, // animated web series
    Q220898: { subkind: "ova", anime: true }, // original video animation
    Q113687694: { subkind: "ova", anime: true }, // original video animation series
    Q1047299: { subkind: "ona", anime: true }, // original net animation
    Q15416: { subkind: "program" }, // television program
  },
  acceptIfNotEpisodic: {},
  exclude: {
    Q21191270: "tv_episode",
  },
  episodicTypes: [],
  externalIds: {
    imdb: "P345",
    tmdb_tv: "P4983",
    tvdb: "P4835",
    tvmaze: "P4372",
    ...ANIME_IDS,
  },
  animeSources: ANIME_SOURCES,
  episodic: true,
};

/**
 * Games. Expansions and downloadable content are kept, marked with a subkind: people track
 * them, and many are typed as games anyway. Mods, editions and game series are not accepted.
 */
export const GAME: KindRule = {
  kind: "game",
  accept: {
    Q7889: {}, // video game
    Q111223304: {}, // video game reboot
    Q209163: { subkind: "expansion" }, // expansion add-on
    Q1066707: { subkind: "dlc" }, // downloadable content
    Q16070115: { subkind: "compilation" }, // video game compilation
  },
  acceptIfNotEpisodic: {},
  exclude: {
    Q7058673: "game_series",
    Q61475894: "cancelled_game",
  },
  episodicTypes: [],
  externalIds: { igdb: "P5794", steam: "P1733", mobygames: "P11688", gog: "P2725" },
  animeSources: [],
  episodic: false,
};

export const RULES: KindRule[] = [MOVIE, TV, GAME];

/** Seasons are not works: they are stored against the series they belong to. */
export const SEASON_TYPES = [
  "Q3464665", // television series season
  "Q100269041", // anime television series season
  "Q125354488", // animated television season (The Simpsons, South Park)
];

/** Every "instance of" value the importer wants to see: works of any kind, and seasons. */
export function acceptedTypes(): string[] {
  return [
    ...new Set([
      ...RULES.flatMap((rule) => [
        ...Object.keys(rule.accept),
        ...Object.keys(rule.acceptIfNotEpisodic),
      ]),
      ...SEASON_TYPES,
    ]),
  ];
}

/** Languages whose labels and aliases are kept for search, in priority order (from v1). */
export const TITLE_LANGUAGES = ["en", "mul", "ja", "ko", "zh", "fr", "es", "pt", "de"] as const;
export const MAX_ALIASES = 20;
export const MAX_TITLE_LENGTH = 200;
