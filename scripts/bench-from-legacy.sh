#!/usr/bin/env bash
# Benchmark search at full catalog size using the `media` table of an old v1 backup.
#
#   scripts/bench-from-legacy.sh /path/to/dump-donguri-XXXX.sql
#
# Creates a separate `donguri_bench` database in the dev Postgres, loads only the catalog rows
# from the backup (no user data), builds the search table from them, and runs the benchmark.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
DUMP="${1:?usage: scripts/bench-from-legacy.sh <backup.sql>}"

psql() { docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 "$@"; }
export DATABASE_URL="postgresql://postgres:password@localhost:5433/donguri_bench"

docker compose up --detach --wait db
psql -d postgres -qc "drop database if exists donguri_bench" -c "create database donguri_bench"
psql -d donguri_bench -q -f /docker-entrypoint-initdb.d/01-extensions.sql
bun run db:migrate

# The COPY header names the backup's own column order; the table is created to match it.
HEADER=$(grep -m1 '^COPY public\.media (' "$DUMP")
COLUMNS=$(sed -E 's/^COPY public\.media \((.*)\) FROM stdin;.*$/\1/' <<<"$HEADER")
psql -d donguri_bench -qc "create table legacy_media ($(sed -E 's/, /  text, /g' <<<"$COLUMNS") text)"
# From the COPY line to the "\." that ends its data.
sed -n '/^COPY public\.media (/,/^\\\.$/p' "$DUMP" \
  | sed '1s/^COPY public\.media/COPY legacy_media/' \
  | psql -d donguri_bench -q
psql -d donguri_bench -Atc "select count(*) || ' legacy rows' from legacy_media"

bun run scripts/bench-legacy-build.ts
bun run scripts/bench-search.ts
