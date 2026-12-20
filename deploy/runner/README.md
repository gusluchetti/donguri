# CI on the home server

The test jobs (lint and unit tests, database tests, browser checks, and a pull request's search benchmark) can run on a machine of the owner's, where the database is already up and
the browser already on disk, instead of on GitHub's machines. It is a speed-up and nothing
depends on it: with the repository variable `HOME_RUNNER` set to anything but `on`, every job
runs on GitHub's machines as before.

The search benchmark runs here for a pull request, with a looser time limit (80 ms, not 50):
this processor is slower and busy with the other jobs. On main it runs on GitHub's machines
with the strict limit, before anything is published.

## What may run here

The repository is public, and a pull request from a fork runs the fork's copy of the workflow,
which could name this machine. Three things stand in the way:

- **Approval.** The repository requires the owner's approval before any outside contributor's
  workflow runs at all (Settings, Actions, General, "Require approval for all external
  contributors"). Do not turn this down while the runners exist.
- **The workflow's switch.** `.github/workflows/ci.yml` sends a run here only when the owner
  started it and it is not from a fork.
- **The box.** A job that got here anyway would find little. It is an ordinary user in a
  container with no Docker, no sudo, no capabilities and a read-only disk. Its network reaches
  two things: the test Postgres, and a proxy that opens HTTPS connections to the public
  internet and refuses every address of the home network, the server and other containers.
  It is wiped after each job. No secret is sent to these jobs: the image is built and
  published on GitHub's machines.

What is left: a job the owner approved or wrote, or a package the tests install, runs code
here. The same is true of running the tests on any machine.

What a job could take is the runner's own key (`state/`), which lets a machine pose as this
runner and receive this repository's jobs. Those jobs carry a read-only token and no secrets.

## What is where

| File | What it is |
|---|---|
| `compose.yml` | the proxy, the test Postgres and three runners, one for each job of a run, on a network with no way out |
| `Dockerfile`, `entrypoint.sh` | the runner: takes one job, then stops and is started clean |
| `proxy.Dockerfile`, `squid.conf` | the way out, and what it refuses |
| `update.sh` | builds with the newest GitHub runner and starts everything |
| `register.sh` | gives the runners their names and keys, once |
| `scripts/ci-db.sh` (in the repository) | hands each job a database in the test Postgres |

Nothing here names the server. Its address stays in the owner's SSH settings.

## Install

On the server, as a user who may use Docker:

1. Copy this folder to the server, and write the repository's name beside it:
   `echo REPO=OWNER/NAME > .env`.
2. `./update.sh` builds the images and starts the proxy and the database.
3. From a machine signed in to GitHub as the owner, send a registration token through:
   `gh api -X POST repos/OWNER/REPO/actions/runners/registration-token --jq .token | ssh SERVER 'cd donguri-runner && ./register.sh OWNER/REPO'`
4. `./update.sh` again starts the runners.
5. `gh variable set HOME_RUNNER --body on`

Run `./update.sh` daily (cron or a timer). GitHub stops sending jobs to a runner that is a few
releases old, and the image carries Bun, the packages and the browser that main asks for: a
job whose lockfile asks for something newer downloads that part, which is slower and still works.

## When the server is off

Jobs sent here wait for it. Send them to GitHub's machines instead:

    gh variable set HOME_RUNNER --body off

and run the waiting ones again. Set it to `on` when the server is back.

## Check the box

    docker compose run --rm --no-deps --entrypoint bash runner-1 -c \
      'curl -s -m 5 --noproxy "*" https://1.1.1.1 >/dev/null && echo OPEN || echo closed'

must say `closed`. `docker logs donguri-runner-proxy-1` lists every connection a job asked
for; a refused one says `TCP_DENIED`.

## Take it out

1. `gh variable set HOME_RUNNER --body off`
2. On the server: `docker compose down --volumes --rmi local`, then delete the folder.
3. Remove the three `donguri-home` runners in the repository's settings (Actions, Runners).
4. Delete this folder. The workflow needs no change: with the variable off it never comes here.
