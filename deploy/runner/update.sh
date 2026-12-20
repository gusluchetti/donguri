#!/usr/bin/env bash
# Build the images with the newest GitHub runner and start (or restart) everything.
# Run once to install and daily after that: GitHub stops sending jobs to an old runner, and the
# image carries the packages and the browser that main asks for.
#
#   ./update.sh
set -Eeuo pipefail
cd "$(dirname "$0")"
# Made here, by this user: Docker would make a missing folder as root.
mkdir -p state

latest="$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | sed -n 's/.*"tag_name": *"v\([^"]*\)".*/\1/p')"
[ -n "$latest" ] || { echo "update.sh: could not read the newest runner version" >&2; exit 1; }
# REPO (OWNER/NAME) is written beside this file when the folder is copied to the server.
repo="$(sed -n 's/^REPO=//p' .env 2>/dev/null | tail -1)"
[ -n "$repo" ] || { echo "update.sh: .env has no REPO=OWNER/NAME" >&2; exit 1; }
printf 'REPO=%s\nRUNNER_VERSION=%s\n' "$repo" "$latest" > .env

docker compose build --pull
if [ -e state/1/.runner ]; then
  docker compose up --detach --remove-orphans
else
  # First run: the runners have no name yet. Start what register.sh needs and stop there.
  docker compose up --detach proxy db
  echo "now register the runners (see register.sh), then run this again"
fi
docker image prune --force >/dev/null
echo "$(date -u +%FT%TZ) runner $latest"
