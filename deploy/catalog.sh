#!/usr/bin/env bash
# Run one importer command in the production stack, one at a time.
#
#   deploy/catalog.sh bootstrap     # fill the catalog from the Wikidata dump
#   deploy/catalog.sh update        # changes since the last run (cron, every 8 hours)
#   deploy/catalog.sh reconcile     # deletions and merges (cron, nightly)
#   deploy/catalog.sh popularity    # page views from QRank, then every score (cron, daily)
#   deploy/catalog.sh feeds         # episodes of the podcasts people track (cron, daily)
#   deploy/catalog.sh igdb          # games' list counts from IGDB, then every score (cron, daily)
#   deploy/catalog.sh tvmaze        # series' seasons and episodes from TVmaze (cron, daily)
#   deploy/catalog.sh pictures      # posters and covers from Wikimedia Commons (cron, weekly)
#   deploy/catalog.sh report        # email about the updates since the last one (cron, every other day)
#   deploy/catalog.sh status        # last run of each stage
#   deploy/catalog.sh changes       # what the last day's updates changed
#
# A second run that starts while one is still going exits at once, so a long bootstrap and a
# scheduled update never write at the same time.
#
# With CATALOG_PING_URL set in deploy/prod.env (a healthchecks.io-style check), a scheduled
# stage reports there: the URL itself on success, the URL plus /fail on failure. The service
# then sends an email when a run fails or when runs stop arriving at all.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

exec 9> /var/lock/donguri-catalog.lock
if ! flock --nonblock 9; then
  echo "$(date -u +%FT%TZ) another catalog run is in progress; skipping: $*"
  exit 0
fi

echo "$(date -u +%FT%TZ) catalog $*"
status=0
docker compose -f docker-compose.prod.yml --env-file deploy/prod.env --profile import \
  run --rm -T importer bun dist/catalog.js "$@" || status=$?

ping_url="$(sed -n 's/^CATALOG_PING_URL=//p' deploy/prod.env 2>/dev/null | tail -1)"
if [ -n "$ping_url" ] && { [ "$1" = update ] || [ "$1" = reconcile ]; }; then
  [ "$status" -eq 0 ] || ping_url="$ping_url/fail"
  curl -fsS -m 10 --retry 3 -o /dev/null "$ping_url" || echo "could not reach the ping URL"
fi
exit "$status"
