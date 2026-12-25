# One image does three jobs, picked by the command:
#
#   bun scripts/start.ts          the web server (default)
#   bun dist/migrate.js           apply database migrations
#   bun dist/catalog.js <stage>   the catalog importer
#
# The build bundles every dependency into dist/, so the final image carries no node_modules:
# just the Bun runtime, about 10 MB of built code and the migration files.

# The base images come from Google's mirror of Docker Hub, which does not turn CI away with
# "429 Too Many Requests".
# Bun is pinned to one version: the tag "1" moves on every release, and 1.5.0 took the image
# from 128 MB to 170 MB overnight with no change here. Move both lines together, on purpose.
FROM mirror.gcr.io/oven/bun:1.5.0-slim AS build
WORKDIR /app
COPY . .
# The version the build carries (scripts/version.sh). Worked out before the build, because
# the git history it is read from is not copied in.
ARG VERSION=""
# The packages are kept beside the image (a cache mount), not in a layer of it: only dist/ goes on
# from here, and writing them all into a layer took longer than installing and building.
RUN --mount=type=cache,target=/root/.bun/install/cache --mount=type=cache,target=/app/node_modules \
  bun install --frozen-lockfile && VERSION="$VERSION" bun run build

FROM mirror.gcr.io/oven/bun:1.5.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
COPY scripts/start.ts ./scripts/start.ts
# igzip and ripgrep: the dump stage decompresses and filters about a terabyte of text through
# them, several times faster than gzip and grep (src/catalog/dump.ts).
# The importer keeps its working files in data unless DATA_DIR points elsewhere.
RUN apk add --no-cache isa-l ripgrep && mkdir data && chown bun:bun data

USER bun
EXPOSE 3000
CMD ["bun", "scripts/start.ts"]
