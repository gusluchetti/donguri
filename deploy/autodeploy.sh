#!/usr/bin/env bash
# Deploy main when it has moved. Cron runs this every minute.
#
# One small request asks GitHub where main is. When that is the commit already checked out,
# nothing else happens. Otherwise the script waits, a minute at a time, until CI has published
# that commit's image (which it does only after every test has passed), then moves the checkout
# to it and runs deploy/deploy.sh. A commit whose image never appears is never deployed.
#
# To hold the site at one version, set IMAGE_TAG in deploy/prod.env to that commit: with
# anything but "latest" there, this script does nothing.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

# Git replaces this file while it runs; the braces make bash read all of it first.
{
  exec 8> /var/lock/donguri-deploy.lock
  flock --nonblock 8 || exit 0

  pinned="$(sed -n 's/^IMAGE_TAG=//p' deploy/prod.env 2>/dev/null | tail -1)"
  [ "${pinned:-latest}" = latest ] || exit 0

  # A request that fails (GitHub or the network is down) is tried again next minute.
  target="$(git ls-remote origin refs/heads/main 2>/dev/null | cut -f1)" || exit 0
  [ -n "$target" ] || exit 0
  [ "$target" != "$(git rev-parse HEAD)" ] || exit 0
  docker manifest inspect "ghcr.io/gusluchetti/donguri:$target" >/dev/null 2>&1 || exit 0

  echo "$(date -u +%FT%TZ) deploying $target"
  git fetch --quiet origin main
  git merge --ff-only --quiet "$target"
  status=0
  deploy/deploy.sh || status=$?
  echo "$(date -u +%FT%TZ) deploy of $target $([ "$status" -eq 0 ] && echo succeeded || echo FAILED)"
  exit "$status"
}
