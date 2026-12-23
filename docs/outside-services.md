# Outside services

donguri is built on Wikidata. Every other service it talks to is an extra: the site works
without it, and it can be taken out in one short change. This page lists them and says how.

## The rules for adding one

- **One module.** The code that talks to the service is one file (and its tests). Nothing else
  imports the service's client or knows its addresses.
- **Its own table.** What the service gave us is stored in tables named for it, never in
  columns on our own tables. Taking the service out is dropping those tables.
- **Off without a key.** With its keys unset the service's code does nothing and the site
  behaves as it did before the service existed. Keys are optional in `.env.example` and
  `deploy/prod.env.example`.
- **Written down here.** A section below with what it does, its terms, and the steps to remove it.

## IGDB

**What it does.** Orders the games that have no Wikipedia page, three in four. A daily catalog
stage reads how many people on IGDB.com have each game on a list and lets that raise the game's
popularity score, never lower it.

**Terms** (IGDB's answer of 2026-12-17). Free, for a paid product too. IGDB.com is credited
where people can find it. The data stays on our server and is never passed on: not in our API,
an export or a dataset.

**Where it lives.**

| What | Where |
|---|---|
| Code | `src/catalog/igdb.ts`, `igdb.test.ts`, `igdb.pg.test.ts` |
| Data | the `igdb_games` table (`igdbGames` in `src/db/schema.ts`) |
| Its place in the score | the `igdb` line of `LIFTS` in `src/catalog/popularity.ts` |
| The stage | `igdb` in `STAGES` and `CHAINS` in `src/catalog/main.ts`; a line in `deploy/cron` and `deploy/catalog.sh` |
| Keys | `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` in `.env` and `deploy/prod.env` |
| Credit | "Data from Wikidata and IGDB" in `src/routes/__root.tsx`; a line in `src/routes/-landing.tsx` |

**To pause it.** Remove the two keys from `deploy/prod.env`. Nothing more is read; the numbers
already stored keep ordering games.

**To take it out.**

1. Delete the three `igdb*` files, the `igdb` line of `LIFTS`, the stage's lines in `main.ts`,
   `deploy/cron` and `deploy/catalog.sh`, and the two credit lines.
2. Delete `igdbGames` from `src/db/schema.ts` and run `bun run db:generate`: the migration it
   writes drops the table, and with it every number IGDB gave us.
3. Remove the keys from `.env.example`, `deploy/prod.env.example` and the droplet's `prod.env`,
   and delete the Twitch application at dev.twitch.tv/console.
4. Deploy, then run `deploy/catalog.sh popularity --force` once so every game is scored again
   without the lift.

Games keep their IGDB link: that id comes from Wikidata (P5794), not from IGDB.

## TVmaze

**What it does.** Seasons and episodes, with names and air dates, for the series whose episodes
Wikidata does not name. Wikidata wins wherever it has them. A daily stage asks which shows changed
and reads ours that are new or changed.

**Terms** (tvmaze.com/api, read 2026-12-22). CC BY-SA, for any purpose, with a link back: the title
page has one under the seasons it filled. Data we pass on carries the same license. 20 requests
every 10 seconds, no key. Its pictures are not under that license and are not read.

**Where it lives.**

| What | Where |
|---|---|
| Code | `src/catalog/tvmaze.ts`, `tvmaze.test.ts`, `tvmaze.pg.test.ts` |
| Data | the `tvmaze_shows` and `tvmaze_episodes` tables |
| Where it is shown | `seasonsOf` and `episodesOfSeason` in `src/features/works/works.data.ts`, `fromTvmaze` in `src/routes/title/-episodes.tsx` |
| The stage | `tvmaze` in `STAGES` in `src/catalog/main.ts`; a line in `deploy/cron` and `deploy/catalog.sh` |

**To pause it.** Take its line out of `deploy/cron`. What is stored stays in use.

**To take it out.** Delete the three files, the uses above, the stage's lines, and the two tables
from `src/db/schema.ts`; then `bun run db:generate`. Episodes people logged on its seasons stay in
their entries, but the pages show no such seasons any more: count those entries first.

## Wikimedia Commons

**What it does.** Posters of films and series, and covers of books, under an open license. donguri
keeps its own copy of each in two sizes and never shows another site's. A weekly stage asks again:
a picture that left Commons, or whose license changed, leaves here too.

**Terms.** Each picture has its own license; only public domain, CC0, CC BY and CC BY-SA are taken
(`isOpen`). The title page names the author and the license, with links to both.

**Where it lives.**

| What | Where |
|---|---|
| Code | `src/catalog/pictures.ts` and its tests; `commonsFiles` and `download` in `src/catalog/api.ts` |
| Data | the `work_pictures` table; the files in `/opt/sites/www/donguri/img`, not in the backups: the stage gets them again |
| Where it is shown | `src/features/works/works.pictures.ts` and what calls it; `PictureCredit` in `Facts.tsx` |
| The address | `img.` before the site's own: a DNS record, a block in `deploy/caddy/site.caddy`, `IMAGES_URL` in `docker-compose.prod.yml` |
| The stage | `pictures` in `STAGES` in `src/catalog/main.ts`; a line in `deploy/cron` and `deploy/catalog.sh` |

**To pause it.** Empty the `work_pictures` table: every title goes back to its drawn poster.

**To take it out.** Delete the code, the uses, the address and the stage's lines, the table from
`src/db/schema.ts` (then `bun run db:generate`), and the folder of files.

## MusicBrainz

**What it does.** The tracks of an album, read when somebody first opens its page and kept.

**Terms** (musicbrainz.org/doc/About/Data_License, read 2026-12-22). This part of its data is CC0.
Genres, tags and ratings there are for non-commercial use only and are not read. One request a
second, no key.

**Where it lives.** `src/catalog/musicbrainz.ts` and its test, the `album_tracks` table,
`getAlbumTracks` in `works.functions.ts` and `src/routes/title/-tracks.tsx`.

**To take it out.** Delete those, and the table from `src/db/schema.ts`; then `bun run db:generate`.

## Resend

**What it does.** Sends one short email every other day: how many titles the catalog updates
since the last email changed, the five best known of them with what changed, which runs failed
and why, and whether the site answers. Nothing about accounts or people is in it.

**Terms.** Resend's free plan (100 emails a day) covers the one every other day this sends.

**Where it lives.**

| What | Where |
|---|---|
| Code | `src/catalog/report.ts`, `report.test.ts`, `report.pg.test.ts` |
| Data | no table: each update's run record (`import_runs.counts`) carries its summary |
| Its place in the update | the `storedWorks` and `summarize` lines of `updateStage` in `src/catalog/update.ts` |
| The stage | `report` in `STAGES` in `src/catalog/main.ts`; a line in `deploy/cron` and `deploy/catalog.sh` |
| Keys | `RESEND_API_KEY`, `REPORT_FROM`, `REPORT_TO` in `.env` and `deploy/prod.env` |

**To pause it.** Remove the three keys from `deploy/prod.env`. The stage then sends nothing.

**To take it out.**

1. Delete the three `report*` files, the two lines in `updateStage`, the stage's lines in
   `main.ts`, `deploy/cron` and `deploy/catalog.sh`, and `object[]` from `Counts` in
   `src/catalog/stages.ts`.
2. Remove the keys from `.env.example`, `deploy/prod.env.example` and the droplet's `prod.env`,
   and the importer's `PUBLIC_URL` line in `docker-compose.prod.yml`.

## Creem

**What it does.** Sells donguri Plus. Creem is the seller on the receipt: it takes the payment,
works out and pays the sales tax, sends receipts, and pays out what is left. donguri sends a
buyer to Creem's checkout and hears back at `/api/creem` when something is paid, canceled or
refunded.

**Terms** (creem.io/pricing, read 2026-12-22). 3.9% and 40 cents a sale, no monthly fee. A
yearly plan loses less to the 40 cents than twelve monthly payments do.

**Where it lives.**

| What | Where |
|---|---|
| Code | `src/features/plus/creem.ts`, `creem.test.ts` |
| Data | the `creem_purchases` table (`creemPurchases` in `src/db/schema.ts`): Creem's numbers, the plan and its dates, never a name, address or card |
| What uses it | the rest of `src/features/plus/`, `src/routes/_authenticated/plus.tsx`, `/api/creem` in `src/server.tsx`, `stopCharging` in `deleteAccount` |
| The gate | the list in `src/features/plus/features.ts`; the server asks it through `requireFeature` in `plus.access.ts` before it gives anything paid out. Pages read `auth.can` to draw locks |
| Keys | the five `CREEM_` lines in `.env` and `deploy/prod.env` |

**To start selling.** Make three products in Creem (a yearly, a monthly and one paid once), and a
webhook to `https://donguri.app/api/creem`. Put their ids and the two keys in `deploy/prod.env`.
Prices are set in Creem and read from there. Try it first with a `creem_test_` key and the card
4111 1111 1111 1111.

**To pause it.** Remove the keys. Nothing is for sale and the plans say "Soon". Who paid keeps the
extras, and plans already sold go on being charged: cancel those in Creem's dashboard first.

**To try it without Creem.** `bun run dev:plus on` gives the account you last used on the dev site
Plus, and `off` takes it away. It writes the purchase a message from Creem would.

**To take it out.**

1. Cancel the open subscriptions in Creem's dashboard.
2. Delete `src/features/plus/`, `scripts/dev-plus.ts`, `plus.tsx`, the `/api/creem` line, the `stopCharging` block, the
   `Plus` parts of `settings.tsx`, `stats.tsx`, `year.$year.tsx`, `privacy.tsx` and `__root.tsx`,
   and `plus` and `can` from `AuthState` (`src/features/account/`). In `stats.functions.ts`, `requireFeature` becomes
   `requireAuth`; `theirs` goes from `display.functions.ts`,
   and `allowedLooks` from `display.ts`.
3. Delete `creemPurchases` from `src/db/schema.ts` and its line in `mergeUsers`, and run
   `bun run db:generate`: the migration it writes drops the table.
4. Remove the keys from `.env.example`, `deploy/prod.env.example` and the droplet's `prod.env`.

Another seller takes the place of `creem.ts` alone: it needs the same functions and the same
`Change` out of its messages.

## Open Library

**What it does.** A Goodreads or StoryGraph file names editions by ISBN; the catalog holds books.
Open Library says which book an ISBN is an edition of. It is asked during an import only, 50
ISBNs at a time, and nothing it says is stored.

**Terms** (openlibrary.org/developers/api, read 2026-12-22). Free, no key, for light use with a
named client. It is not for loading a catalog: that is their monthly file.

**Where it lives.** `src/features/import/openlibrary.ts` and its test; `withBookIds` in
`import.data.ts` calls it. A line on the privacy page.

**To take it out.** Delete the file and `withBookIds`. Books are then found by title and author.

## Steam

**What it does.** Lists the games of a profile somebody types on the import page, with how long
each was played and the day of its last achievement, which stands for when it was last played:
Steam tells that day to nobody but the owner. Only what they import is stored, as entries like any
other: nothing says it came from Steam.

**Terms** (steamcommunity.com/dev/apiterms, read 2026-12-22). Free with a key. A person's data may
be read only when they ask, the privacy page must say what is kept and where, nothing may suggest
Valve backs donguri, and 100,000 calls a day are allowed. An import makes up to 502: two for the
list, and one for each of the 500 most played games. That is about 200 large imports a day; the
number to lower is `MOST_ASKED`.

**Where it lives.** `src/features/import/steam.ts` and its test; `readSteam` and `hasSteam` in
`import.functions.ts`; the Steam form in `src/routes/_authenticated/import.tsx`; `STEAM_API_KEY` in
`.env` and `deploy/prod.env`. A line on the privacy page.

**To pause it.** Remove the key: the form goes away.

**To take it out.** Delete the file, the form, the two uses in `import.functions.ts`, `steam` in
`IMPORT_SOURCES` and the key.
