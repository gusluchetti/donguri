# Classifier fixtures

`entities.json` holds real Wikidata entities, trimmed to the properties the classifier reads and
to a few languages. `refs.json` is the country and language code table from the same import.

| QID        | What it is                    | Why it is here                     |
| ---------- | ----------------------------- | ---------------------------------- |
| Q25188     | Inception                     | Plain feature film                 |
| Q155653    | Spirited Away                 | Anime film with an original title  |
| Q1070468   | The Immigrant (1917)          | Short film, year-only date         |
| Q106639064 | Friends: The Reunion          | Television film                    |
| Q4444      | Wanted                        | Film with five countries of origin |
| Q1079      | Breaking Bad                  | TV series with seasons             |
| Q1582890   | Breaking Bad, season 1        | Season: number on its series link  |
| Q101244908 | Cowboy Bebop                  | Anime series                       |
| Q48741246  | Chernobyl                     | Miniseries                         |
| Q71711995  | (an anime season)             | Season with no number: rejected    |
| Q18515944  | Overwatch                     | Game with no English label         |
| Q163628    | Counter-Strike                | Game with Steam and IGDB ids       |
| Q24807230  | The Witcher 3: Blood and Wine | Expansion                          |
| Q1593353   | Skyrim: Dawnguard             | Downloadable content               |
| Q216930    | Harry Potter (film series)    | Film series: must be rejected      |
| Q8337      | Harry Potter (novel series)   | Not a film at all                  |

To look at how any entity travels through the importer:

```
bun run catalog fetch --only Q25188      # prints the slimmed entity
bun run catalog classify --only Q25188   # prints the classified work, or the rule that rejected it
                                         # (reads entities.jsonl, so the entity must be in the last full fetch)
```

Every new kind adds its own entities and traps here.
