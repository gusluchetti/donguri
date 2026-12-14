# donguri

One catalog for movies, TV, anime and games, built on Wikidata, with accounts on the AT Protocol. TanStack Start (React, server-rendered), Drizzle and Postgres, Tailwind v4, Bun, Biome.

## Commands

- `bun run dev`: local Postgres in Docker and the Vite dev server on http://localhost:3000
- `bun run db:reset`: first run only; creates the schema and loads the sample catalog
- `bun run validate`: Biome with fixes, typecheck, dependency check and tests. Run it before you call work done.

## Design

The design system is in `design/`. Start with `design/README.md`. The rules for interface work are in `.claude/rules/design.md` and load when you open a file under `src/` that ends in `.tsx` or `.css`.
