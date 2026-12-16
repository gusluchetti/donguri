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
/**
 * The sites that list only animation from Japan and its neighbors. Anime News Network is not
 * one of them: its encyclopedia also lists live-action adaptations and western films (Sonic
 * the Hedgehog, The Ring, Battle Royale), so its id is kept but says nothing by itself.
 */
const ANIME_SOURCES = ["mal", "anilist", "anidb"];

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
  externalIds: {
    imdb: "P345",
    tmdb_movie: "P4947",
    letterboxd: "P6127",
    trakt: "P8013",
    rotten_tomatoes: "P1258",
    ...ANIME_IDS,
  },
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
    tvmaze: "P8600",
    trakt: "P8013",
    rotten_tomatoes: "P1258",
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
    // Two games sold as a pair and tracked as one: "Pokémon Red and Blue".
    Q116774927: {}, // Pokémon paired versions
    Q116774997: {}, // paired remakes of Pokémon paired versions
  },
  acceptIfNotEpisodic: {},
  exclude: {
    Q7058673: "game_series",
    Q61475894: "cancelled_game",
  },
  episodicTypes: [],
  externalIds: {
    igdb: "P5794",
    steam: "P1733",
    mobygames: "P11688",
    gog: "P2725",
    hltb: "P2816",
  },
  animeSources: [],
  episodic: false,
};

export const RULES: KindRule[] = [MOVIE, TV, GAME];

/**
 * A work is adult when its type or genre is one of these: pornography, not eroticism. Wikidata
 * tags "erotic film", "sex film" and "sexploitation film" on plenty of mainstream cinema, and
 * "eroge" on visual novels better known for their all-ages editions (Fate/stay night, Kanon),
 * so those are left out on purpose.
 */
export const ADULT_TYPES = new Set([
  "Q291", // pornography
  "Q185529", // pornographic film
  "Q16254232", // pornographic parody film
  "Q10505214", // comedy porn film
  "Q20649407", // stag film
  "Q1777448", // hardcore pornography
  "Q3887864", // gonzo pornography
  "Q7301274", // reality pornography
  "Q4373044", // cartoon pornography
  "Q1067692", // gay pornography
  "Q43096126", // lesbian pornography
  "Q128145358", // gay pornographic film
  "Q125719481", // lesbian pornographic film
  "Q140380310", // bisexual pornographic film
  "Q141693752", // transgender pornographic film
  "Q128150456", // queer porn film
  "Q48743992", // gay pornographic video
  "Q20965835", // adult video in Japan
  "Q85877822", // dojin AV
  "Q172067", // hentai
  "Q7230210", // pornographic video game
]);

/**
 * Age ratings for games, by the property that states them. Items outside these tables
 * ("Rating Pending", or an ESRB rating filed under PEGI) are left out.
 */
export const AGE_RATINGS: Record<string, Record<string, string>> = {
  // ESRB rating
  P852: {
    Q14864327: "esrb:ec",
    Q14864328: "esrb:e",
    Q14864334: "esrb:e", // "Kids to Adults", what E was called until 1998
    Q14864329: "esrb:e10+",
    Q14864330: "esrb:t",
    Q14864331: "esrb:m",
    Q14864332: "esrb:ao",
  },
  // PEGI rating
  P908: {
    Q14915512: "pegi:3",
    Q14915514: "pegi:7",
    Q14915515: "pegi:12",
    Q14915516: "pegi:16",
    Q14915517: "pegi:18",
  },
};

/** Seasons are not works: they are stored against the series they belong to. */
export const SEASON_TYPES = [
  "Q3464665", // television series season
  "Q100269041", // anime television series season
  "Q125354488", // animated television season (The Simpsons, South Park)
];

/**
 * Collections group works: a film series, a game series, a franchise, a fictional universe.
 * They are not works and cannot be tracked; works point at them.
 */
export type CollectionType = "series" | "franchise" | "universe";
export const COLLECTION_TYPES: Record<string, CollectionType> = {
  Q24856: "series", // film series
  Q13593818: "series", // film trilogy
  Q67655225: "series", // film duology
  Q56884562: "series", // animated film series
  Q7058673: "series", // video game series
  Q7725310: "series", // series of creative works
  Q196600: "franchise", // media franchise
  Q130371093: "franchise", // film franchise
  Q141546978: "franchise", // video game franchise
  Q100707163: "franchise", // television franchise
  Q18591554: "franchise", // media mix
  Q559618: "universe", // fictional universe
  Q3275581: "universe", // shared universe
};

/** Properties that put a work in a collection. Only "part of the series" carries a position. */
export const MEMBERSHIP_PROPERTIES = ["P179", "P8345", "P1434"];

/**
 * Links from one work to another, as property -> relation. Each is stored on the work that
 * states it; a page reads both directions ("follows" from here, "followed_by" from there).
 */
export const RELATION_PROPERTIES = {
  P155: "follows",
  P156: "followed_by",
  P144: "based_on",
  P4969: "adapted_as",
  P8646: "expansion_of",
  P2512: "spin_off",
} as const;
export type RelationType = (typeof RELATION_PROPERTIES)[keyof typeof RELATION_PROPERTIES];

/**
 * The people, places, subjects and companies a work points at, by the part they play. They
 * are Wikidata items of any kind, kept by id; their names are looked up afterward (the
 * "names" stage).
 */
export const ENTITY_PROPERTIES = {
  P57: "director",
  P170: "creator",
  P86: "composer",
  P161: "cast",
  P725: "voice",
  P178: "developer",
  P123: "publisher",
  P272: "company",
  P449: "broadcaster",
  P921: "subject",
  P840: "location",
} as const;
export type EntityRole = (typeof ENTITY_PROPERTIES)[keyof typeof ENTITY_PROPERTIES];
/** An anthology can list thirty directors; the first few say what there is to say. */
export const MAX_ENTITIES_PER_ROLE = 10;
/** A cast runs longer than a crew, and the names past the leads still tell titles apart. */
export const MAX_CAST = 20;

/** Every "instance of" value the importer wants to see: works, seasons and collections. */
export function acceptedTypes(): string[] {
  return [
    ...new Set([
      ...RULES.flatMap((rule) => [
        ...Object.keys(rule.accept),
        ...Object.keys(rule.acceptIfNotEpisodic),
      ]),
      ...SEASON_TYPES,
      ...Object.keys(COLLECTION_TYPES),
    ]),
  ];
}

/** Languages whose labels and aliases are kept for search, in priority order (from v1). */
export const TITLE_LANGUAGES = ["en", "mul", "ja", "ko", "zh", "fr", "es", "pt", "de"] as const;
export const MAX_ALIASES = 20;
export const MAX_TITLE_LENGTH = 200;
