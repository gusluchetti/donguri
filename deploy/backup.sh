#!/usr/bin/env bash
# Dump the database to /var/backups/donguri and prune dumps older than 14 days.
# The catalog can be rebuilt from Wikidata; users and catalog entries cannot,
# so copy these dumps off the VM as well (object storage, rsync, …).
set -Eeuo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${BACKUP_DIR:-/var/backups/donguri}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$OUT_DIR/.donguri-$STAMP.dump.partial"

# The dumps hold email addresses: only root reads them.
umask 077
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"

docker compose -f "$REPO_DIR/docker-compose.prod.yml" --env-file "$REPO_DIR/deploy/prod.env" \
  exec -T db pg_dump -U donguri -d donguri --format=custom --compress=6 > "$TMP"

mv "$TMP" "$OUT_DIR/donguri-$STAMP.dump"
find "$OUT_DIR" -name 'donguri-*.dump' -mtime +14 -delete
find "$OUT_DIR" -name '.donguri-*.partial' -mtime +1 -delete

echo "[$(date -u -Iseconds)] wrote $OUT_DIR/donguri-$STAMP.dump"
