# Deploying to a single VM

Everything runs on one machine with Docker Compose: Caddy (TLS), the app, and Postgres
(with `pg_trgm` and `pgvector`). One image is the app, the migration job and the importer.

Sizing: starts on 1 vCPU / 2 GB RAM / 50 GB disk (Ubuntu 24.04, US East). At that size deploy the
image CI publishes rather than building on the VM, and see the sizing variables in
`prod.env.example` when moving up.

## First deploy

1. Create the VM and point DNS at it: `A` (and `AAAA`) records for the domain and `www`.
   Caddy can only obtain certificates once DNS resolves to the VM.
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

```bash
cd /opt/donguri && git pull
deploy/deploy.sh            # pulls the images CI published from main
deploy/deploy.sh --build    # or builds from the checkout, e.g. for a branch
```

The script waits for the app's health check and prints recent logs if it fails. To deploy a specific
commit, set `IMAGE_TAG=<sha>` in `deploy/prod.env`. The images are public on GHCR once the packages
are marked public in the repository's package settings; until then use `--build`.

## Catalog import

The importer is the app image with a different command (see the main README for the stages):

```bash
deploy/catalog.sh bootstrap   # once: fill the catalog from the Wikidata dump
deploy/catalog.sh status      # last run of each stage, with counts
```

`bootstrap` streams the full Wikidata dump (158 GB) from a mirror without storing it; only the
kept entities are written under `IMPORT_DATA_DIR`.

After that the catalog follows Wikidata by itself. `setup-vm.sh` installs two cron entries
(times in UTC, output in `/var/log/donguri/catalog.log`):

| When | Command | What it does |
|---|---|---|
| 01:15, 09:15, 17:15 | `deploy/catalog.sh update` | Items edited or created since the last run |
| 04:45 | `deploy/catalog.sh reconcile` | Items deleted, merged, or no longer of an accepted type |

`catalog.sh` runs one importer command at a time: a run that starts while another is going
exits at once. `update` continues from where the last one stopped (after a bootstrap, from the
date of the dump), so a missed run is caught up by the next. `reconcile` refuses to act when
the answer from Wikidata looks incomplete or would remove more than 2% of the catalog;
`--force` overrides the second check.

To hear about trouble, set `CATALOG_PING_URL` in `prod.env` to a check URL from healthchecks.io
(or any service with the same convention): each scheduled run reports success or failure there,
and the service emails you when a run fails or when runs stop arriving. Separately,
`/api/status` reports the catalog's size and the last update, and answers 503 when no update
has succeeded for 20 hours, so the uptime monitor that watches `/api/health` can watch it too.

## Other sites on the same machine

Caddy also serves any site described in `/opt/sites/conf/*.caddy`, with static files read from
`/opt/sites/www` (mounted in the container as `/srv/sites`, read-only). Another project owns
its files there; deploying Donguri never touches them, and the other way round.

To add a site, point its DNS record at the VM, then:

```bash
mkdir -p /opt/sites/www/example
cat > /opt/sites/conf/example.caddy <<'CADDY'
example.donguri.app {
	encode zstd gzip
	root * /srv/sites/example
	try_files {path} /index.html
	file_server
}
CADDY
cd /opt/donguri && docker compose -f docker-compose.prod.yml --env-file deploy/prod.env \
  exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Caddy gets the certificate on the first request. A site that needs its own server runs as a
separate Compose project and is reached from its site file with `reverse_proxy`; publish its
port on `127.0.0.1` only and proxy to `host.docker.internal:<port>` (add
`extra_hosts: ["host.docker.internal:host-gateway"]` to the caddy service when the first such
site arrives). A broken site file makes the reload fail and leaves the running configuration
as it was.

## Backups

`deploy/backup.sh` runs nightly from cron and keeps 14 days of dumps in `/var/backups/donguri`.
Copy them off the VM too. Restore with:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env exec -T db \
  pg_restore -U donguri -d donguri --clean --if-exists < /var/backups/donguri/donguri-<stamp>.dump
```
