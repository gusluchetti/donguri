#!/usr/bin/env bash
# Build the images with the newest GitHub runner and start (or restart) everything.
# Run once to install and weekly after that: GitHub stops sending jobs to an old runner.
#
#   ./update.sh
set -Eeuo pipefail
cd "$(dirname "$0")"
# Made here, by this user: Docker would make a missing folder as root.
mkdir -p state

latest="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')"
[ -n "$latest" ] || { echo "update.sh: could not read the newest runner version" >&2; exit 1; }
# PLAYWRIGHT_VERSION is written beside this file when the folder is copied to the server.
playwright="$(sed -n 's/^PLAYWRIGHT_VERSION=//p' .env 2>/dev/null | tail -1)"
[ -n "$playwright" ] || { echo "update.sh: .env has no PLAYWRIGHT_VERSION" >&2; exit 1; }
printf 'RUNNER_VERSION=%s\nPLAYWRIGHT_VERSION=%s\n' "$latest" "$playwright" > .env

docker compose build --pull
if [ -e state/1/.runner ]; then
  docker compose up --detach --remove-orphans
else
  # First run: the runners have no name yet. Start what register.sh needs and stop there.
  docker compose up --detach proxy db
  echo "now register the runners (see register.sh), then run this again"
fi
docker image prune --force >/dev/null
echo "$(date -u +%FT%TZ) runner $latest, playwright $playwright"
