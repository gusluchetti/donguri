#!/usr/bin/env bash
# Print the version of this checkout, such as v2026-12-16_0.
#
# The date is the day of the newest commit of main the checkout has; the number counts the
# pushes to main that came before it on that day, so the second push of a day ends in _1.
# main only moves by merged pull requests, one commit on its first-parent line for each, and
# every one of them is deployed: that line is the list of pushes.
#
# A checkout that is not exactly at that commit (the dev site on dev-all, a pull request) says
# so after a plus sign: v2026-12-16_0+dev-all.3f2a1bc is that version of main with more on top.
#
# The day is the one written in the commit, which is the clock of whoever merged it.
#
#   scripts/version.sh
#
# Needs git and the whole history: a shallow clone cannot count a day's pushes, so it fails
# there rather than print a wrong number.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
  echo "version.sh: this clone is shallow; the version needs the whole history" >&2
  exit 1
fi

head="$(git rev-parse HEAD)"

# main as the server has it; a clone without that name is taken to be main itself.
main=origin/main
git rev-parse --verify --quiet "$main^{commit}" >/dev/null || main=HEAD

# The newest push to main that this checkout contains.
base=""
while read -r commit; do
  if git merge-base --is-ancestor "$commit" "$head"; then
    base="$commit"
    break
  fi
done < <(git rev-list --first-parent "$main")
[ -n "$base" ] || base="$head"

# The pushes are read newest first: count those of the first one's day, and stop counting at
# the first of another day. awk reads to the end so git is never cut off mid-write.
version="$(git log --first-parent --date=format:%Y-%m-%d --format=%cd "$base" |
  awk 'NR == 1 { day = $0 } $0 != day { over = 1 } !over { n++ } END { print "v" day "_" n - 1 }')"

if [ "$head" != "$base" ]; then
  branch="$(git symbolic-ref --quiet --short HEAD || echo detached)"
  version="$version+${branch//\//-}.$(git rev-parse --short=7 HEAD)"
fi

echo "$version"
