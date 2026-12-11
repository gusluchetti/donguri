# donguri

A media catalog powered by Wikidata — track movies, TV series, anime, and games.

**Stack**: TanStack Start (React SSR) + Drizzle ORM + Postgres + Fly.io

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

The dev server runs Vite on Bun (`bun --bun vite dev`), the same runtime as production. Under
Node 26 the AT Protocol library cannot look up `*.bsky.social` handles ("does not resolve to a
DID"), so start it through `bun run dev` rather than a bare `vite dev`.

## Build & Deploy

```bash
bun run build          # Vite build → dist/
bun run start          # Serve the production build
bun run dev:prod       # Build and run the production Docker image locally (uses the named tunnel)
fly deploy             # Deploy to Fly.io (runs db:migrate as the release command)
```

## Database

```bash
bun run db:generate    # Generate migrations from schema
bun run db:migrate     # Run pending migrations
bun run db:push        # Push schema changes directly
bun run db:studio      # Open Drizzle Studio
bun run db:reset       # Wipe the local Postgres, migrate it and load the seed catalog
bun run db:seed        # Load the checked-in seed catalog (2,000 movies, no network needed)
```

## Catalog importer (v2)

The rebuilt importer lives in `src/catalog` and fills the `works` tables. It runs in stages; each
reads the previous stage's file from `data/catalog/` and writes its own, so any stage can be
re-run alone.

```bash
bun run catalog select     # Pick the best-known films via SPARQL → qids.txt
bun run catalog fetch      # Download those entities → entities.jsonl, refs.json
bun run catalog classify   # Apply the rules in rules.ts → works.jsonl, rejects.jsonl
bun run catalog load       # Write works.jsonl to the database
bun run catalog all        # fetch → classify → load
bun run catalog status     # Last run of each stage, with counts

bun run catalog fetch --only Q25188      # Trace one entity: print it as fetched
bun run catalog classify --only Q25188   # …and how it classifies, or which rule rejected it
```

### Search benchmark

```bash
bun run bench                                 # The gate CI runs: fresh donguri_bench database, seed
                                              # catalog grown to 500k made-up works, every check
bun run bench:search                          # Just the queries, against DATABASE_URL (timing only
                                              # on a small catalog)
BENCH_EXPLAIN="the" bun run bench:search      # Also print one query's plans
scripts/bench-from-legacy.sh <v1-backup.sql>  # Same checks on the real titles of an old v1 backup
```

The gate fails when the 95th percentile of all runs or any single query's median exceeds 50 ms,
when a search reads more than 8,000 pages, or when one scans the whole search table. Time varies
with the machine; pages read and plan shape do not, so those two catch a regression even on a
noisy CI runner.

Without a `qids.txt`, `fetch` uses the pinned list in `src/catalog/seed/`. Only movies are
supported so far; the v1 importer below still fills the old `media` table.

## Media import

The catalog is built from a Wikidata dump, plus [QRank](https://qrank.wmcloud.org) popularity and
the [anime-offline-database](https://github.com/manami-project/anime-offline-database).

```bash
bun run import:auto         # Full or incremental, depending on what's already imported
bun run import:full         # Download, subset and import from scratch
bun run import:incremental  # Recent Wikidata changes via SPARQL
bun run import:covers       # Fetch cover art (needs TMDB_API_KEY / Twitch credentials)
```

The full Wikidata dump is over 100 GB, so check your disk space before running a full import.

## Checks

```bash
bun run validate       # Biome lint + format, then typecheck
```

## License

[AGPL-3.0](LICENSE)
