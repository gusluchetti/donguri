#!/usr/bin/env bash
# Give each runner its name and key at GitHub. Run once, after update.sh has built the image.
# The registration token is read from standard input, so it is never in a command line or a file:
#
#   gh api -X POST repos/OWNER/REPO/actions/runners/registration-token --jq .token | ./register.sh OWNER/REPO
#
# What it writes to state/ is the runner's own key: it lets a machine take this repository's
# jobs and nothing else. It stays on the server and is in .gitignore.
set -Eeuo pipefail
cd "$(dirname "$0")"

repo="${1:?usage: register.sh OWNER/REPO < token}"
read -r token
for n in 1 2 3 4; do
  # The runner's user (1001) writes its own key; the folder is opened to it for that moment only.
  mkdir -p "state/$n" && chmod 777 "state/$n"
  docker compose run --rm --no-deps --entrypoint bash \
    -e TOKEN="$token" -e REPO="$repo" -e N="$n" -v "$PWD/state/$n:/out" runner-1 -c '
      set -e
      cp -r /opt/actions-runner /tmp/r && cd /tmp/r
      ./config.sh --unattended --url "https://github.com/$REPO" --token "$TOKEN" \
        --name "donguri-home-$N" --labels donguri-home --no-default-labels --disableupdate --replace >/dev/null
      rm -f /out/.runner /out/.credentials /out/.credentials_rsaparams
      cp .runner .credentials .credentials_rsaparams /out/ && chmod 600 /out/.runner /out/.credentials*
    '
  chmod 755 "state/$n"
  echo "registered donguri-home-$n"
done
