#!/usr/bin/env bash
# Run one importer command in the production stack, one at a time.
#
#   deploy/catalog.sh bootstrap     # fill the catalog from the Wikidata dump
#   deploy/catalog.sh update        # changes since the last run (cron, every 8 hours)
#   deploy/catalog.sh reconcile     # deletions and merges (cron, nightly)
#   deploy/catalog.sh status        # last run of each stage
#
# A second run that starts while one is still going exits at once, so a long bootstrap and a
# scheduled update never write at the same time.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

exec 9> /var/lock/donguri-catalog.lock
if ! flock --nonblock 9; then
  echo "$(date -u +%FT%TZ) another catalog run is in progress; skipping: $*"
  exit 0
fi

echo "$(date -u +%FT%TZ) catalog $*"
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env --profile import \
  run --rm -T importer bun dist/catalog.js "$@"
