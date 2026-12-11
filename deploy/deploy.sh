#!/usr/bin/env bash
# Deploy the current checkout on the VM.
#
#   deploy/deploy.sh            # pull the images CI published for IMAGE_TAG (default: latest)
#   deploy/deploy.sh --build    # build the images on the VM from this checkout instead
set -Eeuo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

if [ ! -f deploy/prod.env ]; then
  echo "deploy/prod.env is missing; copy deploy/prod.env.example and fill it in" >&2
  exit 1
fi

compose() {
  docker compose -f docker-compose.prod.yml --env-file deploy/prod.env "$@"
}

if [ "${1:-}" = "--build" ]; then
  compose build app migrate
else
  compose pull app migrate
fi

compose up --detach --remove-orphans --no-build
# Caddy only re-reads its config on reload.
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true

echo "waiting for the app to report healthy…"
for _ in $(seq 1 30); do
  status="$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q app)" 2>/dev/null || echo starting)"
  if [ "$status" = "healthy" ]; then
    echo "app is healthy"
    compose ps
    exit 0
  fi
  sleep 2
done

echo "app did not become healthy; recent logs:" >&2
compose logs --tail 50 app migrate >&2
exit 1
