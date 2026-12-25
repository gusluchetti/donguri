#!/usr/bin/env bash
# The search benchmark's Postgres in CI, with its files in a folder that is cached between runs.
#
#   scripts/ci-bench-db.sh start <folder>   # sets DATABASE_URL for the later steps
#   scripts/ci-bench-db.sh stop <folder>    # leaves the folder ready to be cached
#
# The full-size catalog takes over a minute to build. Kept as the database's own files, it is
# there as soon as they are unpacked; a dump has to be loaded and indexed again (25 seconds).
# When the folder already holds a database, BENCH_SKIP_BUILD=1 tells scripts/bench.sh so.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

action="${1:?usage: ci-bench-db.sh start|stop <folder>}"
folder="$(realpath -m "${2:?usage: ci-bench-db.sh start|stop <folder>}")"
# From Google's mirror of Docker Hub, as is every image CI pulls.
image=mirror.gcr.io/pgvector/pgvector:pg17
name=donguri-bench-db
data=/var/lib/postgresql/data
env_file="${GITHUB_ENV:-/dev/stdout}"

case "$action" in
  start)
    [ ! -e "$folder/PG_VERSION" ] || echo "BENCH_SKIP_BUILD=1" >> "$env_file"
    mkdir -p "$folder"
    # As the user the job runs as, so the cache can read the files. Nothing here is worth keeping
    # through a crash, so it does not wait for the disk; what decides how fast a search is
    # (memory, planner) stays at Postgres's defaults.
    docker run --detach --name "$name" --user "$(id -u):$(id -g)" --publish 127.0.0.1:5435:5432 \
      -e POSTGRES_PASSWORD=password -e POSTGRES_DB=donguri_bench \
      -v "$folder:$data" -v "$PWD/deploy/initdb:/docker-entrypoint-initdb.d:ro" \
      "$image" postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off \
      -c wal_level=minimal -c max_wal_senders=0 >/dev/null
    # Over TCP on purpose: during first-run setup Postgres only listens on its socket.
    for _ in $(seq 1 150); do
      if docker exec "$name" pg_isready -q -h 127.0.0.1 -U postgres; then
        echo "DATABASE_URL=postgresql://postgres:password@localhost:5435/donguri_bench" >> "$env_file"
        exit 0
      fi
      sleep 0.2
    done
    echo "ci-bench-db.sh: Postgres did not start; its log:" >&2
    docker logs --tail 40 "$name" >&2
    exit 1
    ;;
  stop)
    docker stop --timeout 60 "$name" >/dev/null
    docker rm "$name" >/dev/null
    # After a clean stop the write-ahead log holds nothing the tables lack, and is half the size.
    docker run --rm --user "$(id -u):$(id -g)" -v "$folder:$data" "$image" pg_resetwal -f "$data"
    du -sh "$folder"
    ;;
  *)
    echo "ci-bench-db.sh: unknown action $action" >&2
    exit 1
    ;;
esac
