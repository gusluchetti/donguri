# The machine a CI job runs in on the home server: GitHub's runner, Bun, the tools the tests
# call, and the browser the browser checks drive. Nothing in it is secret, and it holds no
# Docker: a job can only run programs, as an ordinary user, inside this one container.
FROM mirror.gcr.io/library/ubuntu:24.04

ARG RUNNER_VERSION
# OWNER/NAME of the repository, to read main's package list from.
ARG REPO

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

# Bun, and what main's lockfile asks for: the packages, kept as Bun's download cache, and the
# browser in the version Playwright wants. A job starts with all three and downloads only
# what its own lockfile has that main's has not. Read-only here, so no job can change what
# the next one gets. Rebuilt when main's package list changes (update.sh runs daily).
ENV PATH=/opt/bun/bin:$PATH
RUN curl -fsSL https://bun.sh/install | BUN_INSTALL=/opt/bun bash && rm -rf /root/.bun
ADD https://raw.githubusercontent.com/${REPO}/main/package.json https://raw.githubusercontent.com/${REPO}/main/bun.lock /opt/seed/
RUN cd /opt/seed \
    && BUN_INSTALL_CACHE_DIR=/opt/bun-cache bun install --frozen-lockfile --ignore-scripts \
    && PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright bunx playwright install --with-deps --only-shell chromium \
    && rm -rf node_modules /var/lib/apt/lists/* /root/.bun /tmp/* && chmod -R a+rX /opt/bun-cache /opt/ms-playwright

COPY entrypoint.sh /entrypoint.sh
USER runner
WORKDIR /home/runner
ENTRYPOINT ["/entrypoint.sh"]
