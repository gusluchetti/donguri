#!/usr/bin/env bash
# Deploy the current checkout on the VM.
#
#   deploy/deploy.sh            # pull the image CI published for IMAGE_TAG (default: latest)
#   deploy/deploy.sh --build    # build the image on the VM from this checkout instead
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
  VERSION="$(scripts/version.sh)" compose build app migrate
else
  compose pull app migrate
fi

docker network inspect web >/dev/null 2>&1 || docker network create web >/dev/null
compose up --detach --remove-orphans --no-build

# Hand this site to the machine's Caddy: a site file, the two modes it can import, and the
# holding page. Caddy itself is not ours; it serves every site file in $SITES_DIR/conf.
env_value() { sed -n "s/^$1=//p" deploy/prod.env | tail -1; }
SITES_DIR="${SITES_DIR:-/opt/sites}"
DOMAIN="$(env_value DOMAIN)"
SITE_MODE="$(env_value SITE_MODE)"
install -d "$SITES_DIR/conf/donguri" "$SITES_DIR/www/donguri"
cp deploy/caddy/live.caddy deploy/caddy/placeholder.caddy "$SITES_DIR/conf/donguri/"
cp -r deploy/placeholder/. "$SITES_DIR/www/donguri/"
sed -e "s/DOMAIN/${DOMAIN:?set DOMAIN in deploy/prod.env}/g" -e "s/SITE_MODE/${SITE_MODE:-placeholder}/g" \
  deploy/caddy/site.caddy > "$SITES_DIR/conf/donguri.caddy"
if ! docker exec caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null; then
  echo "could not reload the machine's Caddy (a container named \"caddy\"); see deploy/README.md" >&2
  exit 1
fi

# The scheduled jobs follow the checkout, so a change to deploy/cron takes effect here.
install -d /var/log/donguri
sed "s|REPO_DIR|$REPO_DIR|g" deploy/cron > /etc/cron.d/donguri
chmod 644 /etc/cron.d/donguri
install -m 644 deploy/logrotate /etc/logrotate.d/donguri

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
