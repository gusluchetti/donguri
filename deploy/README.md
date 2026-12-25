# Deploying to a single VM

The app and Postgres (with `pg_trgm` and `pgvector`) run on one machine with Docker Compose.
One image is the app, the migration job and the importer.

## What the machine provides

The machine is a host for several sites, and its web server is not part of this repository.
Donguri expects:

- a Caddy container named `caddy`, on a Docker network named `web`, publishing ports 80 and 443;
- that Caddy loading every site file in `/opt/sites/conf/*.caddy`, with `/opt/sites/www`
  mounted read-only at `/srv/sites`.

`deploy/deploy.sh` then installs Donguri's own pieces there (`conf/donguri.caddy`,
`conf/donguri/`, `www/donguri/`), joins the app to `web` under the name `donguri`, and asks
Caddy to reload. Nothing else on the machine is touched. On the current droplet this Caddy
lives in `/opt/caddy`, with its own README.

Sizing: starts on 1 vCPU / 2 GB RAM / 50 GB disk (Ubuntu 24.04, US East). At that size deploy the
image CI publishes rather than building on the VM, and see the sizing variables in
`prod.env.example` when moving up.

## First deploy

1. Create the VM and point DNS at it: `A` (and `AAAA`) records for the domain, `www` and
   `img` (posters and covers).
   Caddy can only obtain certificates once DNS resolves to the VM. Set up the machine's Caddy
   (above) if it is a new machine.
2. On the VM, as root:

   ```bash
   git clone https://github.com/gusluchetti/donguri.git /opt/donguri
   cd /opt/donguri
   bash deploy/setup-vm.sh
   cp deploy/prod.env.example deploy/prod.env   # fill in DOMAIN, POSTGRES_PASSWORD, SESSION_SECRET, OAUTH_PRIVATE_KEY_JWK
   chmod 600 deploy/prod.env
   deploy/deploy.sh --build
   ```

   Migrations run automatically (the `migrate` service) before the app starts. With
   `SITE_MODE=placeholder` (the default) visitors get a holding page while the app runs behind it;
   set `SITE_MODE=live` and redeploy to open the site.
3. Update the OAuth redirect URLs at Google/GitHub if those providers are enabled.

## Updating

A merge to main deploys by itself. Every minute cron runs `deploy/autodeploy.sh`, which asks
GitHub where main is (one small request). When main has moved, the script stays and asks for
that commit's image every two seconds, while CI is still at work. CI publishes the image only
after every test has passed; the script then moves the checkout to that commit and runs
`deploy/deploy.sh`, so the site changes a few seconds after CI is done. A commit that fails CI
is never deployed. What it did is in `/var/log/donguri/deploy.log`.

CI's last job on main, "Deploy", waits until `/api/health` on the live site says the new
version. When that does not happen within eight minutes (the deploy failed, the machine is
down, or `IMAGE_TAG` holds the site at one version), the job fails and GitHub emails whoever
merged, at the address their GitHub notifications go to.

A deploy leaves no gap. The new app container starts beside the old one, where Caddy can't see it yet. Once
it answers it joins the `web` network under the same name as the old one, and only then is the
old one stopped, finishing the requests it has. For its last second the old one asks Caddy not to reuse its connections,
so none closes under a request (`scripts/start.ts`). If the new one never gets healthy it is removed, the old one keeps
serving and the deploy fails. For that moment two versions use one database, so a migration
has to suit the version before it as well: add a column in one release, and remove what it
replaces in a later one.

To hold the site at one version, set `IMAGE_TAG=<sha>` in `deploy/prod.env` and run
`deploy/deploy.sh`: nothing deploys by itself until it says `latest` again.

By hand:

```bash
cd /opt/donguri && git pull
deploy/deploy.sh            # pulls the images CI published from main
deploy/deploy.sh --build    # or builds from the checkout, e.g. for a branch
```

The script waits for the app's health check and prints recent logs if it fails. The images are public on GHCR once the packages
are marked public in the repository's package settings; until then use `--build`.

## Which version is running

Every build has a version such as `v2026-12-16_0`: the day of the newest merge to main it has, and how many merges to main
came before that one on the same day, so the second of a day ends in `_1`. `scripts/version.sh` prints it for a checkout.

- In the app: the last line of Settings.
- Over HTTP: `/api/health`, on the live site and on the dev site alike.

The dev site runs a branch, so it says which version of main it holds and what is on top:
`v2026-12-16_0+dev-all.3f2a1bc`.

## Looking at the database

Postgres listens on the machine's own loopback only, so connect through an SSH tunnel. In
DBeaver (or any client with an SSH tab): SSH host and user as you log in to the machine,
database host `127.0.0.1`, port `5432`, database and user `donguri`, password the
`POSTGRES_PASSWORD` line of `deploy/prod.env`. By hand:

```bash
ssh -N -L 5432:127.0.0.1:5432 root@<vm>     # then connect to localhost:5432
```

## What the machine can collect

Donguri keeps no monitoring of its own; it offers three things to whatever the machine runs:

- **Postgres numbers** at `127.0.0.1:9187/metrics` (the `db-metrics` service).
- **Product numbers** at `127.0.0.1:9188/api/metrics` (the app itself, through `app-port`): accounts, people active
  over 1, 7 and 30 days, library entries, titles per kind, and the latest run of each catalog
  stage. Counts only. Caddy answers 404 for that path from outside.
- **One log line per request** from Caddy for the site, with addresses cut to their network
  and no cookies or sign-in codes (`deploy/caddy/site.caddy`).
- **Container output**: the app, the migration job and every importer run write to Docker's
  log, so a collector that reads container logs sees the catalog import as it happens.

## Catalog import

The importer is the app image with a different command (see the main README for the stages):

```bash
deploy/catalog.sh bootstrap   # once: fill the catalog from the Wikidata dump
deploy/catalog.sh status      # last run of each stage, with counts
```

`bootstrap` streams the full Wikidata dump (158 GB) from a mirror without storing it; only the
kept entities are written under `IMPORT_DATA_DIR`.

After that the catalog follows Wikidata by itself. Every deploy installs `deploy/cron` as
`/etc/cron.d/donguri` (times in UTC, output in `/var/log/donguri/catalog.log`, rotated weekly
by `deploy/logrotate`):

| When | Command | What it does |
|---|---|---|
| 01:15, 09:15, 17:15 | `deploy/catalog.sh update` | Items edited or created since the last run |
| 04:45 | `deploy/catalog.sh reconcile` | Items deleted, merged, or no longer of an accepted type |
| 13:30 | `deploy/catalog.sh popularity` | Page views from QRank when it has a newer file (one a week), then every title scored again |
| 14:30 | `deploy/catalog.sh igdb` | For games, how many lists on IGDB.com each is on, then every title scored again. Does nothing until `prod.env` has an IGDB key |

`catalog.sh` runs one importer command at a time: a run that starts while another is going
exits at once. `update` continues from where the last one stopped (after a bootstrap, from the
date of the dump), so a missed run is caught up by the next. `reconcile` refuses to act when
the answer from Wikidata looks incomplete or would remove more than 2% of the catalog;
`--force` overrides the second check.

Search and the lists order titles by a popularity score (`src/catalog/popularity.ts`): page
views from QRank and sitelinks from Wikidata, blended per kind. `update` and `reconcile` score
again at their end, so a new title has its place within the run that brought it. `popularity`
downloads QRank's file (126 MB, deleted once read) only when its version has changed;
`--force` reads it again. If QRank cannot be reached the run fails and the stored numbers stay.

Three games in four have no Wikipedia page, so neither number says anything about them. `igdb`
(`src/catalog/igdb.ts`) reads how many people on IGDB.com have a game on a list and lets that
raise a game, never lower it. It needs `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` in `prod.env`
(a Twitch application, see `prod.env.example`); IGDB asks for a credit people can find, which
the footer and the landing page give. About 1,600 requests and seven minutes a day. Its terms,
and how to take it out again, are in `docs/outside-services.md`.

To hear about trouble, set `CATALOG_PING_URL` in `prod.env` to a check URL from healthchecks.io
(or any service with the same convention): each scheduled run reports success or failure there,
and the service emails you when a run fails or when runs stop arriving. Separately,
`/api/status` reports the catalog's size and the last update, and answers 503 when no update
has succeeded for 20 hours, so the uptime monitor that watches `/api/health` can watch it too.

## Backups

`deploy/backup.sh` runs nightly from cron and keeps 14 days of dumps in `/var/backups/donguri`.
Only root can read them. They are worth copying off the VM: give another machine a key that
can only read that folder, with this in front of it in root's `authorized_keys`, and have it
pull nightly with rsync:

```
command="rrsync -ro /var/backups/donguri",restrict ssh-ed25519 AAAA...
```

Restore with:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env exec -T db \
  pg_restore -U donguri -d donguri --clean --if-exists < /var/backups/donguri/donguri-<stamp>.dump
```
