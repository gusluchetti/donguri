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
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env run --rm importer bun dist/catalog.js bootstrap
```

`bootstrap` streams the full Wikidata dump (158 GB) from a mirror without storing it; only the
kept entities are written under `IMPORT_DATA_DIR`. Scheduled updates arrive with the next step
of the importer; this section grows with them.

## Backups

`deploy/backup.sh` runs nightly from cron and keeps 14 days of dumps in `/var/backups/donguri`.
Copy them off the VM too. Restore with:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env exec -T db \
  pg_restore -U donguri -d donguri --clean --if-exists < /var/backups/donguri/donguri-<stamp>.dump
```
