/**
 * What describes a work besides its genre: themes ("Time travel"), formats ("Silent",
 * "Co-op") and audiences ("Kids"), and the Wikidata items that count as each.
 *
 * The items come from six properties: genre (where Wikidata files most themes), the work's
 * type ("animated film", "miniseries"), game mode, color, "has characteristic" and form of
 * creative work. Like genres, many items fold into
 * one tag and one item can give several.
 */
export type TagKind = "theme" | "format" | "audience";

const TAGS: Record<string, [kind: TagKind, name: string, wikidataIds: string]> = {
  lgbtq: [
    "theme",
    "LGBTQ",
    "Q20442589 Q85133165 Q85422949 Q85341917 Q85632254 Q110876331 Q104097073 Q320568 Q242488 Q33111443 Q845159 Q54251760 Q3139891 Q18211073 Q3294465 Q756926 Q104822202",
  ],
  christmas: ["theme", "Christmas", "Q28026639 Q105702790 Q7050677 Q1443316"],
  "post-apocalyptic": [
    "theme",
    "Post-apocalyptic",
    "Q1341051 Q104123273 Q103016666 Q115101598 Q197949 Q47009776 Q123198231 Q123198290 Q2633346 Q123198181",
  ],
  dystopia: ["theme", "Dystopia", "Q20443008 Q15062348 Q101071244 Q20443047 Q138504282"],
  cyberpunk: ["theme", "Cyberpunk", "Q174526 Q54323360 Q1894374 Q1341831"],
  steampunk: ["theme", "Steampunk", "Q223685 Q63860397"],
  "time-travel": ["theme", "Time travel", "Q104765957 Q104767031 Q135937128 Q104767049 Q2525268"],
  "space-opera": ["theme", "Space opera", "Q468478 Q107542373"],
  "alternate-history": [
    "theme",
    "Alternate history",
    "Q112254601 Q20656352 Q16681627 Q224989 Q16657177",
  ],
  zombies: [
    "theme",
    "Zombies",
    "Q3072049 Q113259205 Q1747837 Q101856615 Q123198231 Q123198290 Q2633346",
  ],
  vampires: ["theme", "Vampires", "Q2137852 Q101893835 Q113259250 Q111019582 Q111019576"],
  werewolves: ["theme", "Werewolves", "Q5258881 Q101761418"],
  monsters: ["theme", "Monsters", "Q1342372 Q1065444"],
  ghosts: ["theme", "Ghosts", "Q31888058"],
  aliens: ["theme", "Alien invasion", "Q2447078"],
  heist: ["theme", "Heist", "Q496523"],
  espionage: ["theme", "Espionage", "Q2297927 Q56320653 Q20664331"],
  "organized-crime": ["theme", "Organized crime", "Q7444356 Q731194"],
  prison: ["theme", "Prison", "Q586250"],
  police: ["theme", "Police", "Q2321734 Q109733630 Q11396323 Q4984974 Q2101714 Q1740789"],
  detective: ["theme", "Detective", "Q25533274 Q56878968 Q186424 Q61719571 Q20665028 Q142336013"],
  legal: ["theme", "Legal", "Q3072039 Q643873 Q2490520"],
  medical: ["theme", "Medical", "Q1786567"],
  politics: [
    "theme",
    "Politics",
    "Q7210294 Q109733333 Q622291 Q7225114 Q2973201 Q11079003 Q1461497 Q2254211 Q28135032 Q106634018",
  ],
  "coming-of-age": [
    "theme",
    "Coming of age",
    "Q102429885 Q102430221 Q135684998 Q2975633 Q223945 Q1312571",
  ],
  buddy: ["theme", "Buddy", "Q663106 Q5442753 Q4984974"],
  "road-trip": ["theme", "Road trip", "Q628165"],
  "martial-arts": ["theme", "Martial arts", "Q1033891 Q3745429 Q169672 Q754803 Q3072042 Q580013"],
  pirates: ["theme", "Pirates", "Q2096633 Q111143082"],
  "survival-story": ["theme", "Survival", "Q15898171 Q100965156"],
  disaster: ["theme", "Disaster", "Q846544"],
  psychological: [
    "theme",
    "Psychological",
    "Q109733304 Q590103 Q63214877 Q108102008 Q109629396 Q604725 Q113940368 Q101240583 Q122360343 Q101240581 Q286328",
  ],
  supernatural: [
    "theme",
    "Supernatural",
    "Q3634883 Q43911809 Q61942616 Q7644030 Q101860688 Q1192185 Q7135551",
  ],
  "dark-fantasy": ["theme", "Dark fantasy", "Q794912 Q111184276 Q136353288"],
  school: ["theme", "School", "Q5366097 Q102430681 Q18450913"],
  "magical-girl": ["theme", "Magical girl", "Q752321"],
  medieval: ["theme", "Medieval", "Q3327002 Q1159457"],
  satire: ["theme", "Satire", "Q138603203 Q128758 Q138603206 Q7225114 Q113940299 Q110540276"],
  parody: ["theme", "Parody", "Q622548 Q113939436 Q170539"],
  "dark-comedy": ["theme", "Dark comedy", "Q5778924 Q53094 Q20652466 Q114444607"],
  slapstick: ["theme", "Slapstick", "Q624771 Q131994264"],
  "romantic-comedy": ["theme", "Romantic comedy", "Q118612349 Q860626 Q136116331"],
  noir: ["theme", "Noir", "Q185867 Q2421031 Q133884291 Q1894374 Q7429985 Q26221026 Q1940294"],
  slasher: ["theme", "Slasher", "Q853630 Q909586"],
  gothic: ["theme", "Gothic", "Q5769663 Q114413232 Q20669641 Q192782 Q19715429"],
  epic: ["theme", "Epic", "Q652256"],
  "anti-war": ["theme", "Anti-war", "Q4774498 Q26225475"],
  erotic: [
    "theme",
    "Erotic",
    "Q599558 Q2439025 Q109733294 Q21233490 Q219559 Q1046788 Q3362070 Q1194365 Q2275499 Q181001 Q2000136 Q3461143 Q747483",
  ],
  crossover: ["theme", "Crossover", "Q21192427"],
  "fairy-tale": ["theme", "Fairy tale", "Q1957385 Q699"],
  revenge: ["theme", "Revenge", "Q2642760 Q2254193 Q116451798"],
  "treasure-hunt": ["theme", "Treasure hunt", "Q22981906"],
  football: ["theme", "Football", "Q1478420 Q3076696 Q56298645 Q106727901"],
  isekai: ["theme", "Isekai", "Q53911753"],
  harem: ["theme", "Harem", "Q690342"],
  "true-crime": ["theme", "True crime", "Q3541116 Q105012024"],
  "true-story": ["theme", "Based on a true story", "Q28146524"],
  propaganda: ["theme", "Propaganda", "Q1935609"],
  religion: [
    "theme",
    "Religion",
    "Q9259727 Q115122793 Q5110393 Q116658403 Q1011299 Q106720962 Q106707362",
  ],
  cooking: ["theme", "Cooking", "Q1457145 Q116236834 Q11080558 Q106392716"],
  travel: ["theme", "Travel", "Q2670855 Q11504513 Q1072723 Q106462625"],
  nature: ["theme", "Nature", "Q1760864"],
  dance: ["theme", "Dance", "Q3072043"],
  exploitation: ["theme", "Exploitation", "Q1067324 Q2292320 Q883179 Q1377546 Q580013 Q583768"],
  silent: ["format", "Silent", "Q226730"],
  "black-and-white": ["format", "Black and white", "Q838368"],
  "live-action-animation": ["format", "Live action and animation", "Q25110269 Q122143112"],
  anthology: ["format", "Anthology", "Q23653 Q336144"],
  miniseries: ["format", "Miniseries", "Q1259759"],
  short: ["format", "Short", "Q24862 Q17517379 Q121742706"],
  independent: ["format", "Independent", "Q459290 Q2762504 Q42201"],
  arthouse: ["format", "Arthouse", "Q1135802 Q790192 Q1190502 Q138829387 Q108084492"],
  "3d": ["format", "3D", "Q229390"],
  vr: ["format", "VR", "Q87741364"],
  mockumentary: ["format", "Mockumentary", "Q459435 Q8812380"],
  docudrama: ["format", "Docudrama", "Q622370 Q472637"],
  sitcom: ["format", "Sitcom", "Q170238 Q17113138 Q4765080"],
  sketch: ["format", "Sketch comedy", "Q743934 Q5778915"],
  telenovela: ["format", "Telenovela", "Q23745"],
  "adult-animation": ["format", "Adult animation", "Q138600175 Q138831212"],
  tokusatsu: ["format", "Tokusatsu", "Q275934"],
  interactive: ["format", "Interactive story", "Q1635956 Q1143118 Q642946"],
  "text-based": ["format", "Text-based", "Q1823737 Q126393551 Q751424"],
  "point-and-click": ["format", "Point and click", "Q11590806 Q2628513"],
  "side-scroller": ["format", "Side-scroller", "Q1223895 Q2281709 Q96146141"],
  arcade: ["format", "Arcade", "Q15613992 Q95124454 Q2941225 Q3177954 Q653928"],
  gacha: ["format", "Gacha", "Q48835388"],
  "open-source": ["format", "Open source", "Q21125433"],
  "single-player": ["format", "Single-player", "Q208850"],
  multiplayer: [
    "format",
    "Multiplayer",
    "Q6895044 Q3297989 Q719798 Q61005756 Q1758804 Q5252671 Q1630770 Q115770254 Q135678890",
  ],
  "co-op": ["format", "Co-op", "Q1758804 Q135678890"],
  "split-screen": ["format", "Split-screen", "Q61005756"],
  "cross-play": ["format", "Cross-play", "Q25339802"],
  "based-on-book": [
    "format",
    "Based on a book",
    "Q52207399 Q52162262 Q98526239 Q52207310 Q136537797",
  ],
  "based-on-manga": ["format", "Based on a manga", "Q104541980"],
  reboot: ["format", "Reboot", "Q111241092"],
  animation: [
    "format",
    "Animation",
    "Q202866 Q17175676 Q11425 Q17517379 Q581714 Q117467246 Q117467240 Q4765076 Q987831 Q136438882 Q626844",
  ],
  "found-footage": ["format", "Found footage", "Q3272147"],
  concert: ["format", "Concert", "Q430525 Q209939 Q20089094"],
  "stand-up": ["format", "Stand-up", "Q145806"],
  puppets: ["format", "Puppets", "Q10475300 Q588750"],
  machinima: ["format", "Machinima", "Q863402"],
  "early-access": ["format", "Early access", "Q17042291"],
  "fan-made": ["format", "Fan-made", "Q1395577 Q2301591"],
  "magical-realism": ["theme", "Magical realism", "Q102439494 Q147516"],
  kids: [
    "audience",
    "Kids",
    "Q2143665 Q1273568 Q18022096 Q27912070 Q56451354 Q131539 Q21615367 Q8275050 Q3811649 Q11163999 Q5806578 Q2389651",
  ],
  teen: [
    "audience",
    "Teen",
    "Q1146335 Q17113138 Q775344 Q1711400 Q127738900 Q102430381 Q111984153 Q1233720 Q11163999",
  ],
};

const SLUGS_BY_ITEM = new Map<string, string[]>();
for (const [slug, [, , ids]] of Object.entries(TAGS)) {
  for (const id of ids.split(" ")) SLUGS_BY_ITEM.set(id, [...(SLUGS_BY_ITEM.get(id) ?? []), slug]);
}

/** Wikidata items -> tag slugs, in Wikidata's order, each once. */
export function tagSlugs(wikidataIds: string[]): string[] {
  return [...new Set(wikidataIds.flatMap((id) => SLUGS_BY_ITEM.get(id) ?? []))];
}

/** Stored slugs as the chips a page draws. */
export function tagRows(slugs: string[]): { id: string; name: string; kind: TagKind }[] {
  return slugs.flatMap((slug) => {
    const tag = TAGS[slug];
    return tag ? [{ id: slug, name: tag[1], kind: tag[0] }] : [];
  });
}
