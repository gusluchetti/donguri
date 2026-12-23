# donguri

A media catalog powered by Wikidata — track movies, TV, anime, games, books, manga, comics, music and podcasts.

**Stack**: TanStack Start (React SSR) + Drizzle ORM + Postgres, on one VM with Docker Compose (see `deploy/`)

Live at [donguri.app](https://donguri.app)

## Development

**Prerequisites**: [Bun](https://bun.sh) and [Docker](https://www.docker.com).
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) is only needed for Bluesky (AT Protocol) sign-in.

```bash
bun install
cp .env.example .env   # then fill in the values you need
bun run dev            # Postgres (Docker) with the sample catalog, and the site on http://localhost:3000
```

`.env.example` documents every variable. Only `DATABASE_URL` (already set for the local Docker
Postgres) is needed to run the app. Google/GitHub OAuth, payments, cover art and email
notifications are optional.

### Bluesky sign-in

AT Protocol OAuth needs a public HTTPS URL that the user's PDS can reach, so `127.0.0.1` isn't
enough. Point a Cloudflare tunnel at `localhost:3000` and set `PUBLIC_URL` to its URL.
A throwaway tunnel works:

```bash
cloudflared tunnel --url http://localhost:3000
```

The maintainer's named tunnel (`donguri-dev`, serving dev.donguri.app) has its own scripts:

```bash
bun run dev:tunnel     # just the tunnel, next to an already running `bun run dev`
bun run dev:all        # Postgres, Vite and the tunnel in one terminal; --prod_copy as for `dev`
```

On Windows with the project living in WSL, run the server inside WSL and the tunnel from Windows,
each in its own terminal:

```powershell
wsl -d archlinux -u root -- bash -lc "cd ~/donguri && bun run dev"
cloudflared tunnel run donguri-dev
```

To try the signed-in pages without a real provider, `bun run dev:session` prints a session token
for a demo account (it refuses to run in production).

`bun run dev:plus on` gives the account you last used on the dev site donguri Plus, and `off` takes
it away. Both take a handle to pick another account, and `--prod_copy` as `dev` does.

The dev server runs Vite on Bun (`bun --bun vite dev`), the same runtime as production, so start
it through `bun run dev` rather than a bare `vite dev`.

## Build & Deploy

```bash
bun run build          # dist/: the site, the server with its dependencies bundled in, and the
                       # migrate and importer tools
bun run start          # Serve the production build (Bun)
bun run image:check    # Build the Docker image and smoke-test it: migrations, seed catalog,
                       # pages and static files over HTTP, against a throwaway Postgres
bun run dev:prod       # Build the image and run it on port 3000 with your .env
```

The image is the Bun runtime plus `dist/` and the migration files, with no `node_modules`
(about 190 MB). The same image is the app, the migration job (`bun dist/migrate.js`) and the
importer (`bun dist/catalog.js <stage>`). CI runs the smoke test on every pull request and again
before publishing to GHCR from `main`. Deployment is described in `deploy/README.md`.

## Database

There are two local databases:

- **`dev_copy`** holds the seed catalog. It is the default, needs no network, and is fine to break.
- **`prod_copy`** holds production's data, for testing on the full catalog and real libraries.

```bash
bun run dev                 # on dev_copy, made and seeded the first time
bun run dev --prod_copy     # on prod_copy
```

Both are migrated to the branch you are on each time they start, whatever `DATABASE_URL` says in
`.env`. A branch older than the last one started may then not run on `prod_copy`: load it again.

```bash
bun run db:generate    # Generate migrations from schema
bun run db:migrate     # Run pending migrations
bun run db:push        # Push schema changes directly
bun run db:studio      # Open Drizzle Studio
bun run db:reset       # Make dev_copy again from the seed catalog; prod_copy is left alone
bun run db:seed        # Load the checked-in seed catalog and the episodes of its best-known series (no network needed)
bun run db:prod-copy <backup.dump>   # Load a production backup into prod_copy (see scripts/prod-copy.sh)
```

## Catalog importer

The importer lives in `src/catalog` and fills the `works` tables. It runs in stages; each
reads the previous stage's file from `data/catalog/` and writes its own, so any stage can be
re-run alone. Every stage streams, so the full catalog never has to fit in memory.

Entities come from one of two interchangeable sources, both writing the same `entities.jsonl`:

- **`dump`** streams the full Wikidata dump (158 GB compressed) through `igzip` and `rg` and
  keeps only entities of an accepted type. Nothing else touches the disk. This is the way to
  fill an empty catalog. `DUMP_URL` picks the file; the default is the Your.org mirror.
- **`fetch`** downloads the entities listed in `qids.txt` from the Wikidata API, 50 at a time.
  This is how updates arrive, and it can also fill a catalog (about 5 hours for 634,000 items).

```bash
bun run catalog bootstrap  # dump → classify → load: fill the catalog from the dump
bun run catalog all        # fetch → classify → load: the same from the API

bun run catalog select     # Every item of an accepted type → qids.txt (--limit N: best-known N)
bun run catalog fetch      # Download those entities → entities.jsonl, refs.json, redirects.jsonl
bun run catalog fetch --resume   # Continue an interrupted fetch
bun run catalog dump       # The same entities from the dump instead (--limit N stops early)
bun run catalog classify   # Apply the rules in rules.ts → works.jsonl, rejects.jsonl
bun run catalog load       # Write works.jsonl to the database
bun run catalog status     # Last run of each stage, with counts (kept in `import_runs`)
bun run catalog changes    # What the last day's updates changed, value by value (`catalog_changes`)

bun run catalog update     # Items changed on Wikidata since the last run → database
bun run catalog update --since 2026-12-01T00:00:00Z   # …or since a given moment
bun run catalog reconcile  # Items deleted, merged or no longer of an accepted type → database
bun run catalog episodes   # Episode counts, names, numbers and air dates per season (update and reconcile run it too)

bun run catalog fetch --only Q25188      # Trace one entity: print it as fetched
bun run catalog classify --only Q25188   # …and how it classifies, or which rule rejected it
```

`load` skips works whose content did not change since the last load, removes works that are
now rejected, and applies merges: a merged item is recorded in `wikidata_redirects` and library
entries move to the surviving id.

### Search benchmark

```bash
bun run bench                                 # The gate CI runs: fresh donguri_bench database, seed
                                              # catalog grown to 500k made-up works, every check
bun run bench:search                          # Just the queries, against DATABASE_URL (timing only
                                              # on a small catalog)
BENCH_EXPLAIN="the" bun run bench:search      # Also print one query's plans
```

The gate fails when the 95th percentile of all runs or any single query's median exceeds 50 ms,
when a search reads more than 8,000 pages, or when one scans the whole search table. Time varies
with the machine; pages read and plan shape do not, so those two catch a regression even on a
noisy CI runner.

Without a `qids.txt`, `fetch` uses the pinned lists in `src/catalog/seed/` (the seed catalog is
the classified result of those, gzipped). Films, series, games, books, manga, comics, albums and
podcasts are supported: series with their seasons where Wikidata has season items, games with
their platforms, manga and comics with their volumes. A podcast's episodes come from the show's
own feed, read when its page is first opened and daily for tracked shows (`feeds`). Works also carry what they are connected to: the collections
they belong to (film and game series, franchises, universes, which are stored but are not
trackable works) and their links to other works (expansion of, follows, based on, spin-off).
On the VM, `update` runs every
8 hours and `reconcile` nightly (see `deploy/README.md`).

## Words

The site speaks English and Brazilian Portuguese. Every word on a page is in `messages/en.json`
and `messages/pt.json` under the same name, and is read as `m.the_name()` from
`~/paraglide/messages`, which `vite`, the tests and `bun run typecheck` write
([Paraglide](https://paraglidejs.com)). Genres have theirs in `src/catalog/genre-names.ts`.
A page is drawn in the language picked in Settings, else the browser's, else English
(`src/lib/language.ts`). A title's text comes from the Wikipedia in that language, or from the
other one where it has none. Titles, what Wikidata says of them and the exported file stay as they
are.

## Importing

`/import` brings a catalog in from another service (`src/features/import/`). The file is read in
the browser by a reader per service (`import.readers.ts`), and only its rows are sent: the server
finds each title by its ids, then by name and year or maker (`matchRows`), and asks about any it is not
sure of. Several rows can be one title here, a season each (`planEntry`). A title already in the
catalog keeps what it has and only gains what it lacks (`fillGaps`). The last import can be
undone; a title changed since stays. To add a service: a reader, its line on the page, a test.

## Speed rules

How pages get their data, so that navigation stays instant. Follow these when adding a page.

- **The loader makes sure the data is there; the component reads it.** A route's `loader` calls
  `queryClient.ensureQueryData(options)` (or `prefetchQuery` for data the page can draw
  without), and the component reads the same options with `useSuspenseQuery` or `useQuery`.
  Nothing is fetched in an effect, and nothing is fetched in both places under different keys.
- **Freshness belongs to the query, not the router.** Each `queryOptions` sets its own
  `staleTime`: catalog data an hour (it changes when the importer runs, and a new build changes
  every key), a user's library until a mutation invalidates it. The router's own stale times
  are zero so they never disagree with it.
- **Links preload on intent** (hover, focus, touch-down), which is the router default here. By
  the time a click lands the data is usually in the cache and the page draws in a few
  milliseconds.
- **No placeholder for fast data.** A pending screen appears only after 150 ms and leaves the
  moment the page is ready; there is no minimum time on screen.
- **One build id** (`BUILD_ID`, set once in `vite.config.ts`) is part of every query key and is
  the same in the server and browser bundles, so the browser keeps what the server rendered.
- **No animations or transitions**, spinners excepted. They were removed, not disabled; the
  design pass brings back the ones that earn it.

`bun run check:pages` (after a build, against a seeded database) holds the first and fifth
rule and a render-time and HTML-size budget per page; `bun run check:size` holds the script
budget. Both run in CI.

## Checks

```bash
bun run validate       # Biome lint + format, typecheck, dependency and layer checks, unit tests
bun run check:deps     # Fails on a package nothing uses, or one imported without being declared
bun run check:layers   # Fails on an import that points up a layer, or a copied block of 10 lines
bun run map            # Draws the layers, who imports whom and every copy: dist/map.html
bun run check:size     # After a build: fails when scripts, styles or the server bundle outgrow their budget
bun run check:browser  # After a build, with a seeded database and Playwright's Chromium: the title page in a real browser
```

The folders of `src` stand in layers, listed at the top of `scripts/map.ts`: pages above features,
features above the importer, the database and the shared parts, the plain tools at the bottom. A
file imports from its own layer or from below, never from above. When a piece is needed further
down than where it is, move the piece down. A new feature gets a place in the list.

## License

The code is under the [AGPL-3.0](LICENSE). You may copy, change and run it. What you change
stays under the same license, and if you run a changed copy as a website, the people who use
it must be able to get your source.

### The name and the acorn

The license covers the code, not the name. "donguri" and the acorn mark identify this project
and the service at [donguri.app](https://donguri.app); the AGPL gives no right to use them.

- A fork or a hosted copy needs its own name and its own mark.
- Saying that something is based on donguri, or works with donguri, is fine.
