# donguri

One catalog for movies, TV, anime, games, books, manga, comics, music and podcasts, built on Wikidata, with accounts on the AT Protocol. TanStack Start (React, server-rendered), Drizzle and Postgres, Tailwind v4, Bun, Biome.

## Commands

- `bun run dev`: local Postgres in Docker and the Vite dev server on http://localhost:3000
- `bun run db:reset`: first run only; creates the schema and loads the sample catalog
- `bun run validate`: Biome with fixes, typecheck, dependency check and tests. Run it before you call work done.

## Design

The design system is in `design/`. Start with `design/README.md`. The rules for interface work are in `.claude/rules/design.md` and load when you open a file under `src/` that ends in `.tsx` or `.css`.

## Outside services

Wikidata is the base. Any other service (IGDB today) is an extra that can be taken out in one short change: one module, tables of its own, off without its keys. The rules and each service's removal steps are in `docs/outside-services.md`; add a section there with any new one.

## Words

Where the app's words and the brand book's differ, the app's win:

- A person's titles are their **catalog**, where the brand book says shelf.
- The score is a **rating**, where the brand book says grade.
- A status has one word for every kind of media. No per-kind wording such as Watching and Playing.
- A title someone keeps coming back to is a **favorite**, for every kind.
- The kind is **Music**, in a label and in a list of kinds. One of its titles is still an album.
