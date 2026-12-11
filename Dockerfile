# syntax=docker/dockerfile:1
#
# One image does three jobs, picked by the command:
#
#   bun scripts/start.ts          the web server (default)
#   bun dist/migrate.js           apply database migrations
#   bun dist/catalog.js <stage>   the catalog importer
#   bun dist/restore-legacy.js    one-off: the first Donguri's accounts (see deploy/README.md)
#
# The build bundles every dependency into dist/, so the final image carries no node_modules:
# just the Bun runtime, about 10 MB of built code and the migration files.

FROM oven/bun:1-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
COPY scripts/start.ts ./scripts/start.ts
# GNU grep: the dump stage filters about a terabyte of text through it, and BusyBox grep is slow.
# The importer keeps its working files in data unless DATA_DIR points elsewhere.
RUN apk add --no-cache grep && mkdir data && chown bun:bun data

USER bun
EXPOSE 3000
CMD ["bun", "scripts/start.ts"]
