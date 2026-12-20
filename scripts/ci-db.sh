#!/usr/bin/env bash
# Hand a CI job its database, and take it back afterwards.
#
#   scripts/ci-db.sh take <empty|seeded|bench> [key]   # sets DATABASE_URL for the later steps
#   scripts/ci-db.sh keep <seeded|bench> <key>         # home server: remember what was built
#   scripts/ci-db.sh drop <empty|seeded|bench>         # home server: remove the job's database
#
# On GitHub's machines the workflow starts a Postgres for the job, and this only says where it
# is. On the home server (deploy/runner) one Postgres stays up, and each job gets a database of
# its own in it. What is slow to build, the sample catalog and the benchmark's full-size one,
# is kept there as a template under <key>, which the workflow makes from the files the build
# reads: the next job with the same key copies the template instead of building it again.
# CI_FRESH_DB=1 tells the later steps that the database is empty and has to be filled.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

action="${1:?usage: ci-db.sh take|keep|drop <kind> [key]}"
kind="${2:?usage: ci-db.sh take|keep|drop <kind> [key]}"
key="${3:-}"
say() { echo "$1" | tee -a "$GITHUB_ENV"; }

if [ -z "${CI_HOME_DB:-}" ]; then
  if [ "$action" = take ]; then
    case "$kind" in
      bench) say "DATABASE_URL=postgresql://postgres:password@localhost:5435/donguri_bench" ;;
      *) say "DATABASE_URL=postgresql://postgres:password@localhost:5434/donguri_test" ;;
    esac
    say "CI_FRESH_DB=1"
  fi
  exit 0
fi

sql() { psql "$CI_HOME_DB/postgres" -v ON_ERROR_STOP=1 -qAtc "$1"; }
name="job_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}_${kind}"
template="tpl_${kind}_${key:0:16}"

case "$action" in
  take)
    # What a job that died left behind, once it is two hours old.
    for old in $(sql "select datname from pg_database where datname like 'job\_%' and (pg_stat_file('base/' || oid || '/PG_VERSION')).modification < now() - interval '2 hours'"); do
      sql "drop database if exists \"$old\" with (force)"
    done
    sql "drop database if exists \"$name\" with (force)"
    if [ "$kind" != empty ] && [ -n "$key" ] && [ -n "$(sql "select 1 from pg_database where datname = '$template'")" ]; then
      sql "create database \"$name\" template \"$template\""
      [ "$kind" != bench ] || say "BENCH_SKIP_BUILD=1"
    else
      sql "create database \"$name\""
      psql "$CI_HOME_DB/$name" -v ON_ERROR_STOP=1 -q -f deploy/initdb/01-extensions.sql
      say "CI_FRESH_DB=1"
    fi
    say "DATABASE_URL=$CI_HOME_DB/$name"
    # A private network between two containers: the app asks for TLS anywhere but localhost.
    say "DATABASE_SSL=disable"
    ;;
  keep)
    [ -n "${CI_FRESH_DB:-}" ] && [ -n "$key" ] || exit 0
    # Copied under a name of its own, then renamed: two jobs keeping the same thing at once
    # cannot leave half a template, and the second one's copy is thrown away.
    sql "drop database if exists \"${name}_keep\""
    sql "create database \"${name}_keep\" template \"$name\""
    if sql "alter database \"${name}_keep\" rename to \"$template\"" 2>/dev/null; then
      for old in $(sql "select datname from pg_database where datname like 'tpl\_${kind}\_%' and datname <> '$template'"); do
        sql "drop database if exists \"$old\""
      done
      echo "kept as $template"
    else
      sql "drop database if exists \"${name}_keep\""
    fi
    ;;
  drop)
    sql "drop database if exists \"$name\" with (force)"
    ;;
  *)
    echo "ci-db.sh: unknown action $action" >&2
    exit 1
    ;;
esac
