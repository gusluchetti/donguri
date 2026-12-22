# Classifier fixtures

`entities.json` holds real Wikidata entities, trimmed to the properties the classifier reads and
to a few languages. `refs.json` is the country and language code table from the same import.

| QID        | What it is                    | Why it is here                       |
| ---------- | ----------------------------- | ------------------------------------ |
| Q25188     | Inception                     | Plain feature film                   |
| Q155653    | Spirited Away                 | Anime film with an original title    |
| Q1070468   | The Immigrant (1917)          | Short film, year-only date           |
| Q106639064 | Friends: The Reunion          | Television film                      |
| Q4444      | Wanted                        | Film with five countries of origin   |
| Q1079      | Breaking Bad                  | TV series with seasons               |
| Q1582890   | Breaking Bad, season 1        | Season: number on its series link    |
| Q101244908 | Cowboy Bebop                  | Anime series                         |
| Q48741246  | Chernobyl                     | Miniseries                           |
| Q71711995  | (an anime season)             | Season with no number: rejected      |
| Q18515944  | Overwatch                     | Game with no English label           |
| Q163628    | Counter-Strike                | Game with Steam and IGDB ids         |
| Q24807230  | The Witcher 3: Blood and Wine | Expansion                            |
| Q1593353   | Skyrim: Dawnguard             | Downloadable content                 |
| Q216930    | Harry Potter (film series)    | Film series: a collection, no film   |
| Q8337      | Harry Potter (novel series)   | Book series: a collection            |
| Q190192    | Dune                          | Novel: literary work, form novel     |
| Q2414756   | The Last Wish                 | Story collection, first in a series  |
| Q11835640  | The Witcher                   | Book series: a collection            |
| Q11784264  | The Lesser Evil               | Single short story: rejected         |
| Q22726     | The Raven                     | Poem: rejected                       |
| Q27863     | Sword Art Online              | Light novel series with volumes      |
| Q482715    | Kuroko's Basketball           | Manga series with volumes            |
| Q340181    | The Walking Dead              | Comic book series, start date only   |
| Q106588507 | Solo Leveling                 | Manhwa, webtoon and webcomic at once |
| Q59696     | Maus                          | Graphic novel                        |
| Q223295    | In Rainbows                   | Album                                |
| Q128795805 | Rising Impact                 | Web anime series                     |
| Q111426635 | Werewolf by Night             | Television special                   |
| Q3239412   | Treehouse of Horror           | Special that is an episode: rejected |
| Q107801214 | Look Back                     | One-shot manga                       |
| Q109943806 | The Yard                      | Podcast show with a feed             |

To look at how any entity travels through the importer:

```
bun run catalog fetch --only Q25188      # prints the slimmed entity
bun run catalog classify --only Q25188   # prints the classified work, or the rule that rejected it
                                         # (reads entities.jsonl, so the entity must be in the last full fetch)
```

After a type joins `rules.ts`, read the items that already have it (an update only sees edits):

```
deploy/catalog.sh refresh --types Q113671041
```

Every new kind adds its own entities and traps here.
