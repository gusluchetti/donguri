#!/usr/bin/env bash
# Start a throwaway Postgres, migrate it, run the *.pg.test.ts suite, and remove it again.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

export DATABASE_URL="postgresql://postgres:password@localhost:5434/donguri_test"

cleanup() {
  docker compose --profile test rm --stop --force --volumes db-test >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker compose --profile test up --detach --wait db-test
bun run db:migrate
bun run test:db:run "$@"
