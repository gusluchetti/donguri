FROM oven/bun:1-slim AS base
WORKDIR /app

# All dependencies (for build)
FROM base AS deps
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

# Production dependencies only (for runtime)
FROM base AS prod-deps
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile --production

# Build
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build

# Importer — full source + dev deps, run on demand (docker-compose.prod.yml)
FROM base AS importer
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .
CMD ["bun", "run", "src/catalog/main.ts", "status"]

# Runtime — Bun slim image (last stage, so it stays the default build target)
FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
COPY drizzle.config.ts ./
COPY scripts ./scripts
COPY package.json ./

EXPOSE 3000
CMD ["bun", "--bun", "--max-old-space-size=600", "scripts/start.mjs"]
