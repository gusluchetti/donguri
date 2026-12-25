#!/usr/bin/env bash
# Deploy main when it has moved. Cron runs this every minute.
#
# One small request asks GitHub where main is. When that is the commit already checked out,
# nothing else happens. Otherwise CI is at work on the new commit: the script stays, and asks for
# that commit's image every two seconds, so the deploy starts the moment CI publishes it (which
# it does only after every test has passed). Then it moves the checkout to the commit and runs
# deploy/deploy.sh. A commit whose image never appears is never deployed; after fifteen minutes
# it is asked for once a minute.
#
# To hold the site at one version, set IMAGE_TAG in deploy/prod.env to that commit: with
# anything but "latest" there, this script does nothing.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

# Git replaces this file while it runs; the braces make bash read all of it first.
{
  exec 8> /var/lock/donguri-deploy.lock
  flock --nonblock 8 || exit 0

  image=ghcr.io/gusluchetti/donguri
  target=""
  for ((try = 0; ; try++)); do
    pinned="$(sed -n 's/^IMAGE_TAG=//p' deploy/prod.env 2>/dev/null | tail -1)"
    [ "${pinned:-latest}" = latest ] || exit 0

    # Main may move again during the wait, so it is asked for every 20 seconds or so. A request
    # that fails (GitHub or the network is down) is tried again next minute.
    if ((try % 10 == 0)); then
      target="$(git ls-remote origin refs/heads/main 2>/dev/null | cut -f1)" || exit 0
      [ -n "$target" ] || exit 0
      [ "$target" != "$(git rev-parse HEAD)" ] || exit 0
      git fetch --quiet origin main 2>/dev/null || exit 0
      merged="$(git show --no-patch --format=%ct "$target")"
    fi

    # Pulling is also the question: it fails at once while there is no such image.
    docker pull --quiet "$image:$target" >/dev/null 2>&1 && break
    (($(date +%s) - merged < 900)) || exit 0
    sleep 2
  done

  # Everything else on the machine runs "latest" (docker-compose.prod.yml), so this image takes
  # that name, and the commit's own name is dropped so that old images do not pile up under it.
  docker tag "$image:$target" "$image:latest"
  docker rmi "$image:$target" >/dev/null

  echo "$(date -u +%FT%TZ) deploying $target"
  git merge --ff-only --quiet "$target"
  status=0
  deploy/deploy.sh --pulled || status=$?
  echo "$(date -u +%FT%TZ) deploy of $target $([ "$status" -eq 0 ] && echo succeeded || echo FAILED)"
  exit "$status"
}
