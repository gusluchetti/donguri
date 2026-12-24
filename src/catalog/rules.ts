/**
 * Classification rules, one entry per kind. Adding a kind means adding an entry here (and its
 * fixtures), not new branching in the classifier. Rules are tried in order and the first that
 * accepts an entity wins, so a film that is also typed as a series is a film unless it has
 * episodes.
 */

import type { WorkKind, WorkType } from "~/db/words";

export type Kind = WorkKind;

type Traits = { format?: string; anime?: boolean };

export interface KindRule {
  kind: Kind;
  /** What people see, where the rule takes one type of its kind: manga among comics. */
  type?: WorkType;
  /** An entity needs at least one of these P31 values to be considered. */
  accept: Record<string, Traits>;
  /**
   * P31 values accepted only when nothing says the entity is episodic. Wikidata's generic
   * "anime" type covers both films and series.
   */
  acceptIfNotEpisodic: Record<string, Traits>;
  /**
   * P31 values accepted only when every other type is one the rule takes too, and nothing says
   * the entity is episodic. "Television special" is also put on award shows, concerts, wrestling
   * nights and Simpsons episodes; the second type, or a season it belongs to, tells them apart.
   */
  acceptAlone?: Record<string, Traits>;
  /**
   * P31 values accepted only when the entity has no number in a series. Wikidata types a comic
   * strip and each single drawing of xkcd alike, and only the drawing is "no. 1175 of xkcd".
   */
  acceptUnnumbered?: Record<string, Traits>;
  /**
   * P31 values too broad to accept alone, as type -> form: the entity is taken only when its
   * "form of creative work" is one of the forms. A "literary work" is a novel, a poem, a
   * treatise or a hymn, and only the form says which.
   */
  acceptWithForm?: Record<string, Record<string, Traits>>;
  /**
   * What a "form of creative work" says of an entity the rule has taken. Wikidata types nearly
   * every album "album" and says apart that it is live, or a compilation.
   */
  forms?: Record<string, Traits>;
  /** P31 values that reject the entity outright, with the reason recorded. */
  exclude: Record<string, string>;
  /** P31 values that reject the entity when it also has episodes or seasons. */
  episodicTypes: string[];
  /** External ID properties stored for this kind, as source name -> property. */
  externalIds: Record<string, string>;
  /** Sources a work must have one of; without it the entity is rejected with the reason. */
  require?: { sources: string[]; reason: string };
  /** Formats that win when an entity's types give several, first to last. */
  formatOrder?: string[];
  /** Sources whose presence marks a work as anime even when its P31 doesn't say so. */
  animeSources: string[];
  /** Whether works of this kind run over time and are counted in episodes and seasons. */
  episodic: boolean;
  /** Published over years without episodes (a manga): its start and end are kept. */
  serial?: boolean;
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
    Q506240: { format: "tv_film" }, // television film
    Q20650540: { anime: true }, // anime film
    Q24862: { format: "short" }, // short film
    Q17517379: { format: "short" }, // animated short film
    Q117209498: { format: "short", anime: true }, // anime short film
    Q226730: {}, // silent film
    Q20667187: { format: "short" }, // silent short film
    Q93204: {}, // documentary film
    Q7751682: {}, // serial film (Les Vampires)
    Q98701476: { format: "tv_film" }, // television film broadcast in two parts
  },
  acceptIfNotEpisodic: {
    Q1107: { anime: true }, // anime (generic)
  },
  acceptAlone: {
    Q1261214: { format: "tv_film" }, // television special (Werewolf by Night)
    Q104775758: { format: "tv_film", anime: true }, // anime television special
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
 * also runs in seasons and episodes; those are marked with a format so they can be told apart.
 */
export const TV: KindRule = {
  kind: "tv",
  accept: {
    Q5398426: {}, // television series
    Q117467246: {}, // animated television series
    Q581714: {}, // animated series
    Q137723542: {}, // Korean animated series
    Q113791292: {}, // animated short film series (Looney Tunes)
    Q63952888: { anime: true }, // anime television series
    Q11086742: { anime: true }, // anime television series (alt)
    Q1107: { anime: true }, // anime (generic); the movie rule has already taken the films
    Q117467261: { anime: true }, // anime series
    Q104775758: { anime: true }, // anime television special, when it has episodes
    Q1259759: { format: "miniseries" },
    Q526877: { format: "web" }, // web series
    Q117467240: { format: "web" }, // animated web series
    Q220898: { format: "ova", anime: true }, // original video animation
    Q113687694: { format: "ova", anime: true }, // original video animation series
    Q1047299: { format: "ona", anime: true }, // original net animation
    Q113671041: { format: "ona", anime: true }, // original net animation series
    Q15416: { format: "program" }, // television program
    Q7603925: { format: "program" }, // documentary television program
    Q846662: { format: "program" }, // game show
    Q622812: { format: "program" }, // talk show
    Q3421644: { format: "program" }, // reality show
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
 * Games. Expansions and downloadable content are kept, marked with a format: people track
 * them, and many are typed as games anyway. Mods, editions and game series are not accepted.
 */
export const GAME: KindRule = {
  kind: "game",
  accept: {
    Q7889: {}, // video game
    Q111223304: {}, // video game reboot
    Q209163: { format: "expansion" }, // expansion add-on
    Q1066707: { format: "dlc" }, // downloadable content
    Q16070115: { format: "compilation" }, // video game compilation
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

/** MyAnimeList, AniList and the rest keep manga and light novels in one list, apart from anime. */
const MANGA_IDS = {
  mal_manga: "P4087",
  anilist_manga: "P8731",
  ann_manga: "P1984",
  mangaupdates: "P11149",
};

/**
 * Books, fiction first: novels, novellas, story collections and light novels. Wikidata types
 * nearly all of them "literary work" and states the form apart, so that type counts only with
 * one of these forms. Poems, plays, single short stories and works with no form stated (most
 * non-fiction) are not taken. Editions and translations are separate items and never works.
 */
const BOOK_FORMS: Record<string, Traits> = {
  Q8261: {}, // novel
  Q149537: { format: "novella" },
  Q12799318: { format: "novella" }, // short novel
  Q1279564: { format: "story_collection" }, // short story collection
  Q747381: { format: "light_novel" },
};
export const BOOK: KindRule = {
  kind: "book",
  accept: {
    ...BOOK_FORMS,
    Q104213567: { format: "light_novel" }, // light novel series: tracked as one title, like a manga
  },
  acceptIfNotEpisodic: {},
  acceptWithForm: {
    Q7725634: BOOK_FORMS, // literary work
    Q47461344: BOOK_FORMS, // written work
  },
  exclude: {
    Q3331189: "edition", // version, edition or translation
  },
  episodicTypes: [],
  externalIds: {
    goodreads: "P8383",
    openlibrary: "P648",
    isfdb: "P1274",
    librarything: "P1085",
    ...MANGA_IDS,
  },
  animeSources: [],
  episodic: false,
  serial: true, // light novel series
};

/**
 * Manga and its neighbors, each tracked as one running title: a manga, manhwa or manhua series,
 * a webtoon. Comics to the tracking and manga to people, as anime is TV; which of them it is, is
 * the format. Listed before comics, so a manhwa that is also a webcomic is a manga.
 */
export const MANGA: KindRule = {
  kind: "comic",
  type: "manga",
  accept: {
    Q21198342: {}, // manga series
    Q8274: {}, // manga
    Q21202185: { format: "one_shot" }, // one-shot manga (Look Back)
    Q865484: { format: "yonkoma" }, // four-panel manga
    Q116505896: { format: "story_collection" }, // manga collection
    Q74262765: { format: "manhwa" }, // manhwa series
    Q562214: { format: "manhwa" }, // manhwa
    Q137637896: { format: "manhua" }, // manhua series
    Q754669: { format: "manhua" }, // manhua
    Q133863495: { format: "manhua" }, // Taiwanese manhua series
    Q137644978: { format: "manhua" }, // Hong Kong manhua series
    Q7978994: { format: "webtoon" },
  },
  acceptIfNotEpisodic: {},
  exclude: {
    Q3331189: "edition",
  },
  episodicTypes: [],
  externalIds: {
    ...MANGA_IDS,
  },
  // Solo Leveling is a manhwa series and a webtoon at once.
  serial: true,
  formatOrder: ["manhwa", "manhua", "webtoon", "one_shot", "yonkoma"],
  animeSources: [],
  episodic: false,
};

/**
 * Comics, each tracked as one running title: a comic book series, a limited series, a graphic
 * novel, a webcomic, a newspaper strip. Single issues, single strips and story arcs are not
 * taken.
 */
export const COMIC: KindRule = {
  kind: "comic",
  accept: {
    Q14406742: {}, // comic book series (The Walking Dead, Invincible)
    Q3297186: { format: "limited_series" }, // limited series (Watchmen)
    Q1004: {}, // comic
    Q725377: { format: "graphic_novel" }, // graphic novel (Maus)
    Q213369: { format: "webcomic" },
  },
  acceptUnnumbered: {
    Q838795: { format: "strip" }, // comic strip (Peanuts)
    Q21191134: { format: "strip" }, // comic strip series (Garfield)
    Q448728: { format: "strip" }, // daily comic strip
  },
  acceptIfNotEpisodic: {},
  exclude: {
    Q3331189: "edition",
  },
  episodicTypes: [],
  externalIds: {
    comicvine: "P5905",
    gcd: "P3589",
  },
  serial: true,
  formatOrder: ["graphic_novel", "webcomic", "limited_series", "strip"],
  animeSources: [],
  episodic: false,
};

/** What sets an album apart, stated as its type or, far more often, as its form. */
const ALBUM_FORMS: Record<string, Traits> = {
  Q209939: { format: "live" }, // live album
  Q20089094: { format: "live" }, // live video album
  Q222910: { format: "compilation" }, // compilation album
  Q109565790: { format: "compilation" }, // double compilation album
  Q723849: { format: "compilation" }, // greatest hits album
  Q4176708: { format: "soundtrack" }, // soundtrack album
  Q60030240: { format: "soundtrack" }, // compilation soundtrack album
  Q108064011: { format: "soundtrack" }, // cast album
  Q963099: { format: "remix" }, // remix album
  Q1892995: { format: "mixtape" },
};

/** Albums and EPs. Singles and songs are not taken. */
export const ALBUM: KindRule = {
  kind: "album",
  accept: {
    Q482994: {}, // album
    Q208569: {}, // studio album
    Q169930: { format: "ep" }, // extended play
    Q107154516: { format: "ep" }, // mini album
    ...ALBUM_FORMS,
  },
  acceptIfNotEpisodic: {},
  forms: ALBUM_FORMS,
  // A live EP is an EP; the songs of a film gathered on one album are its soundtrack.
  formatOrder: ["ep", "mixtape", "soundtrack", "live", "remix", "compilation"],
  exclude: {
    Q59557805: "unreleased_album",
  },
  episodicTypes: [],
  externalIds: {
    musicbrainz: "P436", // release group
    discogs: "P1954", // master
    spotify_album: "P2205",
    apple_music: "P2281",
    allmusic: "P1729",
    genius: "P6217",
  },
  animeSources: [],
  episodic: false,
};

/**
 * Podcast shows that state a feed. Their episodes are read from the feed, not from Wikidata,
 * so a show without one has nothing to follow and is not taken.
 */
export const PODCAST: KindRule = {
  kind: "podcast",
  accept: {
    Q24634210: {}, // podcast show
  },
  acceptIfNotEpisodic: {},
  exclude: {},
  episodicTypes: [],
  externalIds: {
    feed: "P1019", // web feed URL
    apple_podcasts: "P5842",
    spotify_show: "P5916",
    podchaser: "P7998",
    podcast_index: "P11740",
    listen_notes: "P10213",
    pocket_casts: "P9006",
    iheart: "P7324",
  },
  require: { sources: ["feed"], reason: "no_feed" },
  animeSources: [],
  episodic: true,
};

export const RULES: KindRule[] = [MOVIE, TV, GAME, BOOK, MANGA, COMIC, ALBUM, PODCAST];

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
  "Q21997246", // hentai manga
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
  Q29982285: "series", // anime film series
  Q7058673: "series", // video game series
  Q7725310: "series", // series of creative works
  Q277759: "series", // book series
  Q1667921: "series", // novel series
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
  P50: "author",
  P110: "illustrator",
  P175: "performer",
  P264: "label",
  P371: "host",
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
        ...Object.keys(rule.acceptAlone ?? {}),
        ...Object.keys(rule.acceptUnnumbered ?? {}),
        ...Object.keys(rule.acceptWithForm ?? {}),
      ]),
      ...SEASON_TYPES,
      ...Object.keys(COLLECTION_TYPES),
    ]),
  ];
}

/** The forms that say something of a work already taken (`KindRule.forms`). */
export const formsRead = (): string[] => RULES.flatMap((rule) => Object.keys(rule.forms ?? {}));

/** Languages whose labels and aliases are kept for search, in priority order (from v1). */
export const TITLE_LANGUAGES = ["en", "mul", "ja", "ko", "zh", "fr", "es", "pt", "de"] as const;
export const MAX_ALIASES = 20;
export const MAX_TITLE_LENGTH = 200;
