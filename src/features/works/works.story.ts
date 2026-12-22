/**
 * The order a story happens in, for well-known series whose titles came out in another. Kept by
 * hand: Wikidata has no such order. Only series whose timeline is settled are here, and only the
 * titles with a clear place in it; where two overlap, the one that begins first comes first.
 * Ids and names were read from the catalog on 2026-12-22.
 */
const STORIES: [wikidataId: string, title: string][][] = [
  // Star Wars
  [
    ["Q165713", "Star Wars: Episode I – The Phantom Menace (1999)"],
    ["Q181069", "Star Wars: Episode II – Attack of the Clones (2002)"],
    ["Q382289", "Star Wars: The Clone Wars (2008)"],
    ["Q632672", "Star Wars: The Clone Wars (2008)"],
    ["Q42051", "Star Wars: Episode III – Revenge of the Sith (2005)"],
    ["Q97365172", "Star Wars: The Bad Batch (2021)"],
    ["Q27038847", "Solo: A Star Wars Story (2018)"],
    ["Q104154217", "Obi-Wan Kenobi (2022)"],
    ["Q60462338", "Andor (2022)"],
    ["Q28787", "Star Wars Rebels (2014)"],
    ["Q19590955", "Rogue One (2016)"],
    ["Q17738", "Star Wars: Episode IV – A New Hope (1977)"],
    ["Q181795", "Star Wars: Episode V – The Empire Strikes Back (1980)"],
    ["Q181803", "Star Wars: Episode VI – Return of the Jedi (1983)"],
    ["Q56876444", "The Mandalorian (2019)"],
    ["Q104396610", "The Book of Boba Fett (2021)"],
    ["Q104153367", "Ahsoka (2023)"],
    ["Q113275091", "Star Wars: Skeleton Crew (2024)"],
    ["Q6074", "Star Wars: Episode VII – The Force Awakens (2015)"],
    ["Q18486021", "Star Wars: Episode VIII – The Last Jedi (2017)"],
    ["Q20977110", "Star Wars: Episode IX – The Rise of Skywalker (2019)"],
  ],
  // Marvel Cinematic Universe, to Endgame
  [
    ["Q275120", "Captain America: The First Avenger (2011)"],
    ["Q23781129", "Captain Marvel (2019)"],
    ["Q192724", "Iron Man (2008)"],
    ["Q205028", "Iron Man 2 (2010)"],
    ["Q466611", "The Incredible Hulk (2008)"],
    ["Q217020", "Thor (2011)"],
    ["Q182218", "The Avengers (2012)"],
    ["Q1201853", "Thor: The Dark World (2013)"],
    ["Q209538", "Iron Man 3 (2013)"],
    ["Q1765358", "Captain America: The Winter Soldier (2014)"],
    ["Q5887360", "Guardians of the Galaxy (2014)"],
    ["Q20001199", "Guardians of the Galaxy Vol. 2 (2017)"],
    ["Q14171368", "Avengers: Age of Ultron (2015)"],
    ["Q5901134", "Ant-Man (2015)"],
    ["Q18407657", "Captain America: Civil War (2016)"],
    ["Q23894626", "Black Widow (2021)"],
    ["Q23780734", "Black Panther (2018)"],
    ["Q23010088", "Spider-Man: Homecoming (2017)"],
    ["Q18406872", "Doctor Strange (2016)"],
    ["Q22665878", "Thor: Ragnarok (2017)"],
    ["Q22957393", "Ant-Man and the Wasp (2018)"],
    ["Q23780914", "Avengers: Infinity War (2018)"],
    ["Q23781155", "Avengers: Endgame (2019)"],
  ],
  // Alien
  [
    ["Q192686", "Prometheus (2012)"],
    ["Q20430699", "Alien: Covenant (2017)"],
    ["Q116200246", "Alien: Earth (2025)"],
    ["Q103569", "Alien (1979)"],
    ["Q115932544", "Alien: Romulus (2024)"],
    ["Q104814", "Aliens (1986)"],
    ["Q108543", "Alien 3 (1992)"],
    ["Q458314", "Alien Resurrection (1997)"],
  ],
  // The Chronicles of Narnia
  [
    ["Q477831", "The Magician's Nephew (1955)"],
    ["Q485093", "The Lion, the Witch, and the Wardrobe (1950)"],
    ["Q157360", "The Horse and His Boy (1954)"],
    ["Q218950", "Prince Caspian (1951)"],
    ["Q331656", "The Voyage of the Dawn Treader (1952)"],
    ["Q331669", "The Silver Chair (1953)"],
    ["Q289130", "The Last Battle (1956)"],
  ],
  // Metal Gear
  [
    ["Q247935", "Metal Gear Solid 3: Snake Eater (2004)"],
    ["Q1996911", "Metal Gear Solid: Portable Ops (2006)"],
    ["Q2005935", "Metal Gear Solid: Peace Walker (2010)"],
    ["Q11879017", "Metal Gear Solid V: Ground Zeroes (2014)"],
    ["Q717600", "Metal Gear Solid V: The Phantom Pain (2015)"],
    ["Q6552947", "Metal Gear (1987)"],
    ["Q1995422", "Metal Gear 2: Solid Snake (1990)"],
    ["Q6582527", "Metal Gear Solid (1998)"],
    ["Q907226", "Metal Gear Solid 2: Sons of Liberty (2001)"],
    ["Q846167", "Metal Gear Solid 4: Guns of the Patriots (2008)"],
    ["Q930345", "Metal Gear Rising: Revengeance (2013)"],
  ],
  // Halo
  [
    ["Q747836", "Halo Wars (2009)"],
    ["Q283878", "Halo: Reach (2010)"],
    ["Q276217", "Halo: Combat Evolved (2001)"],
    ["Q252804", "Halo 2 (2004)"],
    ["Q1628364", "Halo 3: ODST (2009)"],
    ["Q137802", "Halo 3 (2007)"],
    ["Q45028", "Halo 4 (2012)"],
    ["Q16888147", "Halo 5: Guardians (2015)"],
    ["Q20831013", "Halo Wars 2 (2017)"],
    ["Q54913666", "Halo Infinite (2021)"],
  ],
  // Kingdom Hearts
  [
    ["Q281110", "Kingdom Hearts: Birth by Sleep (2010)"],
    ["Q225912", "Kingdom Hearts (2002)"],
    ["Q843205", "Kingdom Hearts: Chain of Memories (2004)"],
    ["Q938641", "Kingdom Hearts 358/2 Days (2009)"],
    ["Q626802", "Kingdom Hearts II (2005)"],
    ["Q1083444", "Kingdom Hearts Coded (2008)"],
    ["Q2301369", "Kingdom Hearts 3D: Dream Drop Distance (2012)"],
    ["Q3265748", "Kingdom Hearts III (2019)"],
    ["Q96603714", "Kingdom Hearts: Melody of Memory (2020)"],
  ],
  // God of War
  [
    ["Q2298167", "God of War: Ascension (2013)"],
    ["Q1341921", "God of War: Chains of Olympus (2008)"],
    ["Q817369", "God of War (2005)"],
    ["Q573779", "God of War: Ghost of Sparta (2010)"],
    ["Q573768", "God of War: Betrayal (2007)"],
    ["Q2252689", "God of War II (2007)"],
    ["Q1129452", "God of War III (2010)"],
    ["Q18345138", "God of War (2018)"],
    ["Q99397916", "God of War Ragnarök (2022)"],
  ],
  // Yakuza
  [
    ["Q17634308", "Yakuza 0 (2015)"],
    ["Q1608476", "Yakuza (2005)"],
    ["Q684160", "Yakuza 2 (2006)"],
    ["Q1808354", "Yakuza 3 (2009)"],
    ["Q2320846", "Yakuza 4 (2010)"],
    ["Q1705552", "Yakuza 5 (2012)"],
    ["Q20983112", "Yakuza 6: The Song of Life (2018)"],
    ["Q66900968", "Yakuza: Like a Dragon (2020)"],
    ["Q116980103", "Like a Dragon Gaiden: The Man Who Erased His Name (2023)"],
    ["Q116980062", "Like a Dragon: Infinite Wealth (2024)"],
    ["Q130330734", "Like a Dragon: Pirate Yakuza in Hawaii (2025)"],
  ],
  // Red Dead Redemption
  [
    ["Q27438121", "Red Dead Redemption 2 (2018)"],
    ["Q548203", "Red Dead Redemption (2010)"],
    ["Q1030206", "Red Dead Redemption: Undead Nightmare (2010)"],
  ],
  // Foundation
  [
    ["Q783533", "Prelude to Foundation (1988)"],
    ["Q938629", "Forward the Foundation (1993)"],
    ["Q753894", "Foundation (1951)"],
    ["Q839800", "Foundation and Empire (1952)"],
    ["Q853927", "Second Foundation (1953)"],
    ["Q932592", "Foundation's Edge (1982)"],
    ["Q1050014", "Foundation and Earth (1986)"],
  ],
  // Fast & Furious
  [
    ["Q155476", "The Fast and the Furious (2001)"],
    ["Q222867", "2 Fast 2 Furious (2003)"],
    ["Q380996", "Fast & Furious (2009)"],
    ["Q401976", "Fast Five (2011)"],
    ["Q5516100", "Fast & Furious 6 (2013)"],
    ["Q213208", "The Fast and the Furious: Tokyo Drift (2006)"],
    ["Q14650496", "Furious 7 (2015)"],
    ["Q19829521", "The Fate of the Furious (2017)"],
    ["Q56559254", "Hobbs & Shaw (2019)"],
    ["Q29466808", "F9 (2021)"],
    ["Q31271369", "Fast X (2023)"],
  ],
  // Indiana Jones
  [
    ["Q179215", "Indiana Jones and the Temple of Doom (1984)"],
    ["Q174284", "Raiders of the Lost Ark (1981)"],
    ["Q185658", "Indiana Jones and the Last Crusade (1989)"],
    ["Q182373", "Indiana Jones and the Kingdom of the Crystal Skull (2008)"],
    ["Q24278982", "Indiana Jones and the Dial of Destiny (2023)"],
  ],
  // Underworld
  [
    ["Q755715", "Underworld: Rise of the Lycans (2009)"],
    ["Q164804", "Underworld (2003)"],
    ["Q646025", "Underworld: Evolution (2006)"],
    ["Q680989", "Underworld: Awakening (2012)"],
    ["Q21130624", "Underworld: Blood Wars (2016)"],
  ],
  // The Hunger Games, books
  [
    ["Q81925268", "The Ballad of Songbirds and Snakes (2020)"],
    ["Q126390804", "Sunrise on the Reaping (2025)"],
    ["Q11678", "The Hunger Games (2008)"],
    ["Q837140", "Catching Fire (2009)"],
    ["Q40354", "Mockingjay (2010)"],
  ],
  // The Hunger Games, movies
  [
    ["Q96377121", "The Hunger Games: The Ballad of Songbirds and Snakes (2023)"],
    ["Q126390739", "The Hunger Games: Sunrise on the Reaping (2026)"],
    ["Q212965", "The Hunger Games (2012)"],
    ["Q574583", "The Hunger Games: Catching Fire (2013)"],
    ["Q4142083", "The Hunger Games: Mockingjay – Part 1 (2014)"],
    ["Q10307713", "The Hunger Games: Mockingjay – Part 2 (2015)"],
  ],
  // The Conjuring
  [
    ["Q29841731", "The Nun (2018)"],
    ["Q21511509", "Annabelle: Creation (2017)"],
    ["Q111784581", "The Nun II (2023)"],
    ["Q15733440", "Annabelle (2014)"],
    ["Q5540479", "The Conjuring (2013)"],
    ["Q55973412", "Annabelle Comes Home (2019)"],
    ["Q48674258", "The Curse of La Llorona (2019)"],
    ["Q21001651", "The Conjuring 2 (2016)"],
    ["Q64145552", "The Conjuring: The Devil Made Me Do It (2021)"],
    ["Q114802043", "The Conjuring: Last Rites (2025)"],
  ],
  // Devil May Cry
  [
    ["Q839794", "Devil May Cry 3: Dante's Awakening (2005)"],
    ["Q840889", "Devil May Cry (2001)"],
    ["Q583601", "Devil May Cry 2 (2003)"],
    ["Q751936", "Devil May Cry 4 (2008)"],
    ["Q55076932", "Devil May Cry 5 (2019)"],
  ],
  // Mad Max
  [
    ["Q248775", "Mad Max (1979)"],
    ["Q1125262", "Mad Max 2 (1981)"],
    ["Q426663", "Mad Max Beyond Thunderdome (1985)"],
    ["Q100361125", "Furiosa: A Mad Max Saga (2024)"],
    ["Q1757288", "Mad Max: Fury Road (2015)"],
  ],
  // Breaking Bad
  [
    ["Q14925221", "Better Call Saul (2015)"],
    ["Q1079", "Breaking Bad (2008)"],
    ["Q61741521", "El Camino: A Breaking Bad Movie (2019)"],
  ],
  // Despicable Me
  [
    ["Q13619743", "Minions (2015)"],
    ["Q60997779", "Minions: The Rise of Gru (2022)"],
    ["Q4447", "Despicable Me (2010)"],
    ["Q637212", "Despicable Me 2 (2013)"],
    ["Q22997984", "Despicable Me 3 (2017)"],
    ["Q113373276", "Despicable Me 4 (2024)"],
  ],
  // Wizarding World
  [
    ["Q18199330", "Fantastic Beasts and Where to Find Them (2016)"],
    ["Q18199331", "Fantastic Beasts: The Crimes of Grindelwald (2018)"],
    ["Q18199332", "Fantastic Beasts: The Secrets of Dumbledore (2022)"],
    ["Q102438", "Harry Potter and the Philosopher's Stone (2001)"],
    ["Q102244", "Harry Potter and the Chamber of Secrets (2002)"],
    ["Q102448", "Harry Potter and the Prisoner of Azkaban (2004)"],
    ["Q102225", "Harry Potter and the Goblet of Fire (2005)"],
    ["Q102235", "Harry Potter and the Order of the Phoenix (2007)"],
    ["Q161687", "Harry Potter and the Half-Blood Prince (2009)"],
    ["Q161678", "Harry Potter and the Deathly Hallows – Part 1 (2010)"],
    ["Q232009", "Harry Potter and the Deathly Hallows – Part 2 (2011)"],
  ],
];

/** A story's first and last title are enough to have an order; fewer are not. */
const FEWEST = 2;

/**
 * The titles of a collection in the order of their story, or null when none is known. The story
 * with the most titles in the collection is the one it tells, so a trilogy inside a franchise
 * needs no list of its own.
 */
export function storyOrder<T extends { wikidataId: string }>(members: readonly T[]): T[] | null {
  const byId = new Map(members.map((member) => [member.wikidataId, member]));
  const best = STORIES.map((story) => story.flatMap(([id]) => byId.get(id) ?? [])).reduce((a, b) =>
    b.length > a.length ? b : a,
  );
  return best.length >= FEWEST ? best : null;
}

/** For the tests: every id listed, a story at a time. */
export const storyIds = STORIES.map((story) => story.map(([id]) => id));
