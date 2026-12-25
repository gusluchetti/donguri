#!/usr/bin/env bash
# Prove a built image works before it is published: start it against a throwaway Postgres, run
# the migrations and the seed catalog through the image itself, then check pages, static files
# and the health endpoint over HTTP.
#
#   scripts/smoke-image.sh <image>      # e.g. donguri:local
#
# Everything it starts is removed when it exits. SMOKE_PORT picks the host port (default 3900).
# EXPECT_VERSION is the version the image was built with; when set, the health endpoint must say it.
# SMOKE_DB_IMAGE names the Postgres image, for CI to take it from a mirror of Docker Hub.
# IMAGE_MAX_MB is the size budget for the files inside the image (default 200; it was 170 when the budget was set, 145 of it the Bun 1.5 runtime).
set -Eeuo pipefail

IMAGE="${1:?usage: scripts/smoke-image.sh <image>}"
PORT="${SMOKE_PORT:-3900}"
NAME="donguri-smoke-$$"
BASE="http://127.0.0.1:$PORT"
DB_URL="postgresql://postgres:smoke@$NAME-db:5432/donguri"

cleanup() {
  docker rm -f "$NAME-app" "$NAME-db" >/dev/null 2>&1 || true
  docker network rm "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

failures=0
check() { # check <description> <command...>
  local what="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "  ok    $what"
  else
    echo "  FAIL  $what"
    failures=$((failures + 1))
  fi
}
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$BASE$1"; }
body() { curl -s --max-time 15 "$BASE$1"; }
header() { curl -s -o /dev/null -D - --max-time 15 "$BASE$1" | tr -d '\r' | grep -i "^$2:"; }
in_image() { docker run --rm --network "$NAME" -e DATABASE_URL="$DB_URL" -e DATABASE_SSL=disable "$IMAGE" "$@"; }

echo "image: $IMAGE ($(docker image inspect "$IMAGE" --format '{{.Size}}' | awk '{printf "%d MB", $1 / 1000000}'))"

docker network create "$NAME" >/dev/null
docker run -d --name "$NAME-db" --network "$NAME" \
  -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=donguri \
  -v "$(cd "$(dirname "$0")/.." && pwd)/deploy/initdb:/docker-entrypoint-initdb.d:ro" \
  --tmpfs /var/lib/postgresql/data "${SMOKE_DB_IMAGE:-pgvector/pgvector:pg17}" >/dev/null

echo "inside the image:"
check "runs as a non-root user" test "$(docker run --rm "$IMAGE" id -u)" != 0
check "carries no node_modules" docker run --rm "$IMAGE" sh -c '! find / -name node_modules -not -path "/proc/*" | grep -q .'
contents_mb="$(docker run --rm "$IMAGE" sh -c 'du -skx / 2>/dev/null | cut -f1' | awk '{printf "%d", $1 / 1024}')"
check "contents fit the size budget (${contents_mb} MB of ${IMAGE_MAX_MB:-200} MB)" test "$contents_mb" -le "${IMAGE_MAX_MB:-200}"

# Postgres got ready meanwhile. Over TCP on purpose: during first-run setup it only listens on
# its socket.
for _ in $(seq 1 300); do
  docker exec "$NAME-db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
  sleep 0.2
done
check "migrations apply" in_image bun dist/migrate.js
check "migrations are safe to run twice" in_image bun dist/migrate.js
check "seed catalog loads" in_image bun dist/catalog.js seed
check "import run is recorded" sh -c "docker run --rm --network '$NAME' -e DATABASE_URL='$DB_URL' -e DATABASE_SSL=disable '$IMAGE' bun dist/catalog.js status | grep -q '^seed  *ok'"
check "has the tools the dump stage pipes through" docker run --rm "$IMAGE" sh -c "echo x | gzip | igzip -dc | rg -F -q x"

docker run -d --name "$NAME-app" --network "$NAME" -p "127.0.0.1:$PORT:3000" \
  -e DATABASE_URL="$DB_URL" -e DATABASE_SSL=disable -e PUBLIC_URL="$BASE" \
  -e SESSION_SECRET=smoke-test-secret-smoke-test-secret "$IMAGE" >/dev/null
for _ in $(seq 1 150); do
  [ "$(status /api/health)" = 200 ] && break
  sleep 0.2
done

echo "over HTTP:"
check "health endpoint answers" test "$(status /api/health)" = 200
if [ -n "${EXPECT_VERSION:-}" ]; then
  check "health endpoint says the version ($EXPECT_VERSION)" sh -c "curl -s --max-time 15 '$BASE/api/health' | grep -qF '\"version\":\"$EXPECT_VERSION\"'"
fi
check "home page renders" sh -c "curl -s --max-time 15 '$BASE/' | grep -q donguri"
check "sign-in page renders" test "$(status /login)" = 200
check "film page reads the database" sh -c "curl -s --max-time 15 '$BASE/title/Q47703' | grep -q Godfather"
# The list's first title, asked of the database: which one it is depends on the scores.
top="$(docker exec "$NAME-db" psql -U postgres -d donguri -tAc "select w.wikidata_id from work_popularity p join works w on w.id = p.work_id order by p.score desc nulls last, p.work_id limit 1")"
check "search page lists the best known title" sh -c "curl -s --max-time 15 '$BASE/search' | grep -qF '\"$top\"'"
check "product numbers are served" sh -c "curl -s --max-time 15 '$BASE/api/metrics' | grep -q '^donguri_accounts '"
check "profile sends a visitor to sign in" test "$(status /profile)" = 307
check "unknown page is a 404" test "$(status /no-such-page)" = 404

asset="$(body / | grep -oE '/assets/[A-Za-z0-9_.-]+\.js' | head -1)"
check "home page references a script" test -n "$asset"
check "script is served" test "$(status "$asset")" = 200
check "script is JavaScript" sh -c "curl -s -o /dev/null -D - '$BASE$asset' | grep -qi '^content-type: .*javascript'"
check "script is cached for good" sh -c "curl -s -o /dev/null -D - '$BASE$asset' | grep -qi '^cache-control: .*immutable'"
check "service worker is always re-checked" sh -c "curl -s -o /dev/null -D - '$BASE/sw.js' | grep -qi '^cache-control: no-cache'"
check "manifest has its content type" sh -c "curl -s -o /dev/null -D - '$BASE/manifest.json' | grep -qi '^content-type: application/manifest+json'"
check "files outside the site are not served" sh -c "! curl -s --path-as-is --max-time 15 '$BASE/assets/../../../../etc/passwd' | grep -q '^root:'"
check "container stops cleanly" sh -c "docker stop -t 10 '$NAME-app' >/dev/null && test \"\$(docker inspect -f '{{.State.ExitCode}}' '$NAME-app')\" = 0"

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed; app log:"
  docker logs --tail 40 "$NAME-app" 2>&1 | sed 's/^/    /'
  exit 1
fi
echo "all checks passed"
