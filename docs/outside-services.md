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

## Resend

**What it does.** Sends one short email every other day: how many titles the catalog updates
since the last email changed, the five best known of them with what changed, and whether the
site answers. Nothing about accounts or people is in it.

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
