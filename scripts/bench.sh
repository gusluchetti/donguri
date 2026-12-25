#!/usr/bin/env bash
# The search gate, end to end: a fresh `donguri_bench` database, the seed catalog grown to full
# size with made-up works, then every check in scripts/bench-search.ts.
#
#   bun run bench
#
# Locally this uses the dev Postgres from docker-compose.yml, leaves dev_copy and prod_copy alone,
# and drops its own database when it is done.
# In CI the database is created by scripts/ci-bench-db.sh; set BENCH_SKIP_CREATE=1 and DATABASE_URL.
# With BENCH_SKIP_BUILD=1 the catalog is taken as already there (CI keeps its files between runs);
# migrations still run, so a catalog older than the newest migration is brought up to date.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${BENCH_SKIP_CREATE:-}" ]]; then
  psql() { docker compose exec -T db psql -U postgres -v ON_ERROR_STOP=1 "$@"; }
  export DATABASE_URL="postgresql://postgres:password@localhost:5433/donguri_bench"
  docker compose up --detach --wait db
  psql -d postgres -qc "drop database if exists donguri_bench" -c "create database donguri_bench"
  trap 'psql -d postgres -qc "drop database if exists donguri_bench with (force)"' EXIT
  psql -d donguri_bench -q -f /docker-entrypoint-initdb.d/01-extensions.sql
fi

bun run db:migrate
if [[ -z "${BENCH_SKIP_BUILD:-}" ]]; then
  bun run db:seed
  bun run scripts/bench-corpus.ts "${BENCH_WORKS:-500000}"
fi
# A catalog that failed to grow must fail the gate, not pass it easily.
BENCH_MIN_TERMS="${BENCH_MIN_TERMS:-900000}" bun run scripts/bench-search.ts
