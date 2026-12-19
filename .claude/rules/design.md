---
paths:
  - "src/**/*.{tsx,css}"
---

# Design system

Before you change anything a user sees, read `design/README.md`. It is the brand book. It wins over habit and over what the code does today.

## Where things are

- `design/tokens.json` is the source of every colour, radius, shadow, font and type style. `design/tokens.css` is the same list as a Tailwind v4 `@theme` block, and `src/app.css` imports it: the app has no second copy.
- `design/reference/parts.css` and `parts.js` hold every shared part as it was designed: button, choice (segment), field, tabs, table, progress bar, infobox, poster tile, grade knob, grade chart, the four sounds, and each part's hover, pressed, focus and disabled states.
- `design/reference/desktop.*` and `phone.*` are the page layouts. `states.*` is the states sheet and the poster's trip between pages.
- `design/reference/poster/` is the poster's letters as designed: `letters.js` is the reference for `src/features/works/components/poster.ts`, `faces/` and `fonts/` are the seven faces as outlines and as font files, and `letters.jpg` is the target.
- `design/screens/` is every page as a finished picture. Open `design/screens/index.html` in a browser to look at them. Do not read those HTML files: they are large and generated.

## How to work

- Use tokens only. Never write a raw colour, radius, shadow or font family in a component. If no token fits, stop and ask; do not invent one.
- Before you build a part, find it in `design/reference/`. Port how it looks and behaves into React and this repo's conventions. The reference is plain HTML, CSS and JavaScript with sample data; do not copy its scaffolding.
- After a change to a page, run the app, take a screenshot at 1280 wide and at 375 wide, compare each with the matching file in `design/screens/s/`, and fix what differs. Then run `bun run validate`.
- Where the brand book is silent, follow its closest rule and say what you chose in the pull request. Do not edit anything under `design/`: the design changes in the design system first and is copied here.

## The rules most often broken

- Link colour is for links and nothing else. A title already on the shelf is `link-seen`.
- A gradient means "raised and pressable". Only the two gradient pairs exist, plus the knob's face.
- One action colour. Kind colours (`movie`, `tv`, `anime`, `manga`, `book`, `comic`, `music`, `podcast`, `game`) are a word beside a title, never a pill. Grade colour is on the grade knob only.
- `radius-0` for posters, tables, the infobox and bars; `radius-1` for buttons, fields and segments; round for the knob alone.
- Serif for the page title, section headings and the name; sans for everything else. No upper-case labels. Monospace only for a Wikidata ID.
- Desktop spends the width in two or three columns of information. A phone is one column with the bottom bar.
- Hover is instant and only where a pointer can hover. Only posters and the knob move. A page appears at once; the one trip between pages is a picked poster's, to its title and back.
- Icons are Phosphor, regular weight, and only where they help. No emoji.
- Copy is plain and literal, in sentence case.
