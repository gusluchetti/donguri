#!/usr/bin/env bash
# Load a production backup into a second local database, donguri_prod, beside the seed one.
#
#   bun run db:prod-copy <donguri-stamp.dump>     a file written by deploy/backup.sh
#
# The seed database is not touched: development uses whichever one DATABASE_URL names, so
# going back to the seed is changing that one line. An earlier copy is replaced.
#
# Sessions and sign-in tokens are left out, so nothing that signs a person in on production
# reaches this machine. Accounts and libraries are loaded; the dump file itself holds email
# addresses and is yours to delete afterwards.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

dump="${1:?usage: bun run db:prod-copy <backup.dump>}"
[ -f "$dump" ] || { echo "no such file: $dump" >&2; exit 1; }
name=donguri_prod

docker compose up --detach --wait db
db="$(docker compose ps --quiet db)"
in_db() { docker exec "$db" "$@"; }
trap 'in_db rm -f /tmp/prod.dump /tmp/prod.list' EXIT

# pg_restore runs inside the container so its version always matches the server.
docker cp "$dump" "$db":/tmp/prod.dump
in_db sh -c 'pg_restore --list /tmp/prod.dump \
  | grep -Ev "TABLE DATA public (sessions|oauth_sessions|oauth_states) " > /tmp/prod.list'

in_db dropdb --username postgres --if-exists --force "$name"
in_db createdb --username postgres "$name"
in_db pg_restore --username postgres --dbname "$name" --jobs 4 --no-owner \
  --use-list /tmp/prod.list /tmp/prod.dump
in_db psql --username postgres --dbname "$name" --quiet --command "vacuum analyze"

# Production may be a few migrations behind this checkout.
url="postgresql://postgres:password@localhost:5433/$name"
DATABASE_URL="$url" bun run db:migrate

in_db psql --username postgres --dbname "$name" --tuples-only --command \
  "select count(*) || ' works, ' || pg_size_pretty(pg_database_size(current_database())) from works"
echo "To use it, set this in .env and restart the dev server:"
echo "  DATABASE_URL=\"$url\""
