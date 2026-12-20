# The machine a CI job runs in on the home server: GitHub's runner, Bun, the tools the tests
# call, and the browser the browser checks drive. Nothing in it is secret, and it holds no
# Docker: a job can only run programs, as an ordinary user, inside this one container.
FROM mirror.gcr.io/library/ubuntu:24.04

ARG RUNNER_VERSION
ARG PLAYWRIGHT_VERSION

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
      ca-certificates curl git jq unzip xz-utils postgresql-client isal ripgrep \
    && rm -rf /var/lib/apt/lists/*

# Ubuntu's own "ubuntu" user is 1000; the runner gets a number of its own.
RUN useradd --create-home --uid 1001 --shell /bin/bash runner

# GitHub turns away a runner that is more than a few releases old: update.sh rebuilds weekly.
RUN mkdir /opt/actions-runner && cd /opt/actions-runner \
    && curl -fsSL "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-x64-${RUNNER_VERSION}.tar.gz" | tar xz \
    && ./bin/installdependencies.sh && rm -rf /var/lib/apt/lists/*

# Bun, only to fetch the browser here; a job installs the Bun it asks for.
# The browser's version follows the lockfile; a job that wants another one downloads it.
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN curl -fsSL https://bun.sh/install | BUN_INSTALL=/opt/bun bash \
    && cd /tmp && /opt/bun/bin/bunx "playwright@${PLAYWRIGHT_VERSION}" install --with-deps --only-shell chromium \
    && rm -rf /var/lib/apt/lists/* /root/.bun /tmp/*
ENV PLAYWRIGHT_BROWSERS_PATH=

COPY entrypoint.sh /entrypoint.sh
USER runner
WORKDIR /home/runner
ENTRYPOINT ["/entrypoint.sh"]
