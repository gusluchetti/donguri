#!/usr/bin/env bash
# Deploy the current checkout on the VM.
#
#   deploy/deploy.sh            # pull the image CI published for IMAGE_TAG (default: latest)
#   deploy/deploy.sh --build    # build the image on the VM from this checkout instead
#   deploy/deploy.sh --pulled   # the image is on the machine already (deploy/autodeploy.sh)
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
elif [ "${1:-}" != "--pulled" ]; then
  compose pull app migrate
fi

docker network inspect web >/dev/null 2>&1 || docker network create web >/dev/null

# The app is swapped without a gap: the new container starts beside the old one, away from the
# network Caddy is on. Once it answers it joins that network, where Caddy knows both by the one
# name "donguri", and only then is the old one stopped: a new version that does not work is never
# asked for a page. For a moment two versions share the database, so a migration must suit the
# version before it too.
address() { # address <container>: where the machine itself reaches it
  docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$1" 2>/dev/null | awk '{ print $1 }'
}
# Asked by this script ten times a second, rather than waiting for Docker's own health check.
healthy() { # healthy <container>: wait up to a minute for it to answer
  local at deadline=$((SECONDS + 60))
  while [ "$SECONDS" -lt "$deadline" ]; do
    at="$(address "$1" || true)"
    [ -n "$at" ] && curl -fs --noproxy '*' --max-time 5 -o /dev/null "http://$at:3000/api/health" && return 0
    sleep 0.1
  done
  return 1
}
old="$(compose ps -q app)"
if [ -n "$old" ]; then
  # A container that an interrupted deploy left behind would be taken for the new one.
  compose rm --force app >/dev/null 2>&1 || true
  compose run --rm migrate
  compose up --no-start --no-build --no-deps --no-recreate --scale app=$(($(wc -w <<<"$old") + 1)) app
  new="$(compose ps --all --quiet app | grep -vxF "$old" || true)"
  if [ -n "$new" ]; then
    docker network disconnect web "$new"
    docker start "$new" >/dev/null
  fi
  if [ -z "$new" ] || ! healthy "$new"; then
    echo "the new app did not become healthy; the old one keeps serving. Its logs:" >&2
    [ -z "$new" ] || { docker logs --tail 50 "$new" >&2; docker rm -f "$new" >/dev/null; }
    exit 1
  fi
  # The first page a server renders is its slowest: have it over with before a visitor asks.
  curl -s --noproxy '*' --max-time 5 -o /dev/null "http://$(address "$new"):3000/" || true
  docker network connect --alias donguri web "$new"
  # shellcheck disable=SC2086
  docker stop -t 30 $old >/dev/null
  # shellcheck disable=SC2086
  docker rm $old >/dev/null
fi
compose up --detach --remove-orphans --no-build

# Hand this site to the machine's Caddy: a site file, the two modes it can import, and the
# holding page. Caddy itself is not ours; it serves every site file in $SITES_DIR/conf.
env_value() { sed -n "s/^$1=//p" deploy/prod.env | tail -1; }
SITES_DIR="${SITES_DIR:-/opt/sites}"
DOMAIN="$(env_value DOMAIN)"
SITE_MODE="$(env_value SITE_MODE)"
install -d "$SITES_DIR/conf/donguri" "$SITES_DIR/www/donguri/img"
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
if healthy "$(compose ps -q app)"; then
  echo "app is healthy"
  compose ps
  exit 0
fi

echo "app did not become healthy; recent logs:" >&2
compose logs --tail 50 app migrate >&2
exit 1
