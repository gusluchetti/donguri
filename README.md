# donguri

A media catalog powered by Wikidata — track movies, TV series, anime, and games.

**Stack**: TanStack Start (React SSR) + Drizzle ORM + Postgres, on one VM with Docker Compose (see `deploy/`)

Live at [donguri.app](https://donguri.app)

## Development

**Prerequisites**: [Bun](https://bun.sh) and [Docker](https://www.docker.com).
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) is only needed for Bluesky (AT Protocol) sign-in.

```bash
bun install
cp .env.example .env   # then fill in the values you need
bun run db:reset       # first run only: create the schema and load the sample catalog
bun run dev            # local Postgres (Docker) + Vite dev server on http://localhost:3000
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
bun run dev:all        # Postgres, Vite and the tunnel in one terminal
```

On Windows with the project living in WSL, run the server inside WSL and the tunnel from Windows,
each in its own terminal:

```powershell
wsl -d archlinux -u root -- bash -lc "cd ~/donguri && bun run dev"
cloudflared tunnel run donguri-dev
```

To try the signed-in pages without a real provider, `bun run dev:session` prints a session token
for a demo account (it refuses to run in production).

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

```bash
bun run db:generate    # Generate migrations from schema
bun run db:migrate     # Run pending migrations
bun run db:push        # Push schema changes directly
bun run db:studio      # Open Drizzle Studio
bun run db:reset       # Wipe the local Postgres, migrate it and load the seed catalog
bun run db:seed        # Load the checked-in seed catalog (2,000 movies, no network needed)
```

## Catalog importer

The importer lives in `src/catalog` and fills the `works` tables. It runs in stages; each
reads the previous stage's file from `data/catalog/` and writes its own, so any stage can be
re-run alone. Every stage streams, so the full catalog never has to fit in memory.

Entities come from one of two interchangeable sources, both writing the same `entities.jsonl`:

- **`dump`** streams the full Wikidata dump (158 GB compressed) through `gunzip` and `grep` and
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

bun run catalog update     # Items changed on Wikidata since the last run → database
bun run catalog update --since 2026-12-01T00:00:00Z   # …or since a given moment
bun run catalog reconcile  # Items deleted, merged or no longer of an accepted type → database
bun run catalog episodes   # Per-season episode counts from Wikidata's episode items (update runs it too)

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
the classified result of those, gzipped). Films, series and games are supported: series with their seasons where Wikidata has season
items, games with their platforms. Works also carry what they are connected to: the collections
they belong to (film and game series, franchises, universes, which are stored but are not
trackable works) and their links to other works (expansion of, follows, based on, spin-off).
On the VM, `update` runs every
8 hours and `reconcile` nightly (see `deploy/README.md`).

## Checks

```bash
bun run validate       # Biome lint + format, typecheck, dependency check, unit tests
bun run check:deps     # Fails on a package nothing uses, or one imported without being declared
bun run check:size     # After a build: fails when scripts, styles or the server bundle outgrow their budget
```

## License

[AGPL-3.0](LICENSE)
