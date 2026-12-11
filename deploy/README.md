# Deploying to a single VM

Everything runs on one machine with Docker Compose: Caddy (TLS), the app, and Postgres
(with `pg_trgm` and `pgvector`). The importer is a separate one-shot container run from cron.

Sizing: starts on 1 vCPU / 2 GB RAM / 50 GB disk (Ubuntu 24.04, US East). At that size deploy the
images CI publishes rather than building on the VM, and see the sizing variables in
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

## Full Wikidata import (temporary volume)

The full dump needs ~100 GB of scratch space, which the VM's own disk doesn't have.

1. Create a ~150 GB block volume at the provider, attach it, format and mount it at `/mnt/import`.
2. Set `IMPORT_DATA_DIR=/mnt/import` in `deploy/prod.env`.
3. Run the import (several hours; use `tmux`):

   ```bash
   docker compose -f docker-compose.prod.yml --env-file deploy/prod.env run --rm importer bun run src/import/main.ts full
   ```

4. Set `IMPORT_DATA_DIR` back to `./data`, unmount, detach and delete the volume.

Import state is kept on the `import_state` Docker volume, not on the temporary volume, so the
daily cron job carries on with incremental updates afterwards. A full import becomes due again
after `DUMP_MAX_AGE_DAYS` (default 14); raise it in `deploy/prod.env` if you don't want the daily
job to attempt a full dump without the big volume attached.

## Backups

`deploy/backup.sh` runs nightly from cron and keeps 14 days of dumps in `/var/backups/donguri`.
Copy them off the VM too. Restore with:

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env exec -T db \
  pg_restore -U donguri -d donguri --clean --if-exists < /var/backups/donguri/donguri-<stamp>.dump
```
