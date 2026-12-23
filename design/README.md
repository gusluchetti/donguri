donguri is one catalog for movies, TV, anime, games, books, manga, comics, music and podcasts: search a title, put it on your shelf, grade it out of 100, see what friends logged. The data comes from Wikidata and the account lives on the AT Protocol.

The design is the old web brought up to date: a plain page, real link colours, tables, an infobox beside the article, serif titles over a plain sans, and controls that look raised because they are. There are five themes: `dark`, the usual one, `light`, `paper` (Warm Paper), `midnight` and `forest`.

## Rules

**Links.** A link to a title, person or genre is `link`. Once the title is on your shelf it is `link-seen`, everywhere it appears. Links are underlined on hover only. Link colour is never used for anything that is not a link.

**Tables and posters.** A list of titles has two views, switched with a Table / Posters control (List / Posters on a phone). The table has a header row, numbers right-aligned in tabular figures, a 16px poster chip before each title and your grade in the last column. The poster view is a grid with a one-line title and a year under each. Your catalog has a third, List: names alone in columns, each with its rating. Filters open under the toolbar in one wrapping row, and each one that is on is a small button with an ×. A title with something new since you last opened it says New after its name, in ink. A favorite has a star there: solid `ink`, sharp corners, centred on the capitals. Facts about one title go in the infobox: poster on top, then label and value rows.

**Pages.** Search results and lists come 50 to a page, with Previous, the page number and Next at the foot, as plain links. No infinite scroll: search is for finding a title, not for wandering. A new page opens at its top, and the page is in the address.

**Type.** Titles, section headings and the name are `serif` (Source Serif 4): `text-title`, `text-heading`, `text-wordmark`. Everything else is `sans` (Source Sans 3): `text-body`, `text-control`, `text-cell`, `text-meta`, `text-th`. Headings inside a side rail are 13px sans, not serif. Monospace is allowed for a Wikidata ID such as Q886 and nowhere else. No upper-case labels.

**Gradients.** Two pairs exist and nothing else: `raised-top` over `raised-bottom`, and `accent-top` over `accent-bottom`. Always vertical, two stops, top to bottom. A gradient means "this is raised": buttons, table headers, segments, the top bar, the head of the infobox, a bar's fill. The one other lit surface is the face of the grade knob, which is its grade colour lightened at the top. Never on the page ground, text or a divider. Raised things also take the `lip` shadow. A pressed control goes flat in the bottom stop and moves 1px down.

**Colour.** One action colour: the primary button, the selected segment, progress, the current-tab underline. Text on it is `on-accent`. Control borders are `line-strong`; `line` alone never outlines a control. Grade colour (`grade-low`, `grade-mid`, `grade-high`) lives on the grade knob and nowhere else: a grade in a table, a row or a chart stays ink, so it never competes with the kind colours.

**Themes.** A theme is the same tokens with other values, and nothing else: no part of the app asks which theme is on. The page wears it as `data-theme` on its root, and a piece of a page can wear another, as the cards in Settings do. In every theme `ink` stands at least 7:1 on its grounds, other text 4.5:1, and control borders and kind words 3:1; a test measures all of them. Hover brightens in a dark theme and darkens in a light one (`lift`). Posters are the same in all five.

**Shape.** Posters, table cells, the infobox and bars are cut paper: `radius-0`. Buttons, fields and segments take `radius-1`. `radius-round` is for the grade knob and nothing else.

**Density.** Body copy is 15px, table cells 14.5px. Space on a 4px step: `space-2` inside a cell, `space-4` as the phone gutter, `space-6` between sections. A table row is about 31px tall unless its title wraps.

**Structure.** Separate things with whitespace, a `line` hairline and type weight, in that order. `surface` marks the infobox and form fields. No panel inside a panel.

**The grade knob.** A grade is set by turning a knob, not dragging a slider. The knob is a coin: a ring that fills to the grade, and a face in the grade's colour with the number on it in `bg`. The colour slides from `grade-low` at 0 through `grade-mid` at 50 to `grade-high` at 100, mixed in OKLCH. A title not graded yet shows a neutral raised face with a dash. There is no number field beside it: drag around it, use the arrow keys (Shift for tens), or focus it and type. Make it as large as its place allows: 56px in the desktop log band, 88px on a phone.

**The grade chart.** Grades are drawn as two lines on one axis from 0 to 100. The strong line, in `accent` with a dot per ten, is the average per grade across each ten, rounded a little. Behind it in `line-strong` is the count of titles at each exact grade. Pointing anywhere picks a grade and reads out both numbers; arrow keys do the same. Offer the same numbers as a table behind its "All" link.

**Other charts.** A chart narrower than its column sits in the middle of it, its key and its reading with it. One figure is one colour, `accent`: bars from nothing, a 2px line, or a shape filled a fifth as strong. A year of days is a grid of squares, from `surface` through four steps to `accent`. No legend for a single figure. Every chart reads out what is pointed at under itself, by pointer or arrow keys, or has its numbers in a table beside it. The kind colours are used only for kinds.

**States.** Hover exists only where a pointer can hover, and it is instant: buttons and segments brighten, a field's border goes to `ink-2`, links and tabs underline, a table row takes `surface`, a poster lifts 2px with a `line-strong` edge under it. Pressed: a button sinks 1px and goes flat in its bottom stop; a phone row takes `surface`. Disabled: flat `surface`, `line` border, `ink-3` text, no gradient, because a gradient means it can be pressed. Focus: 2px solid `focus`, offset 2px, on every control.

**Motion.** Almost nothing moves. A poster lifts in 80 ms. The knob follows the hand, and sweeps for 120 ms when a click, a key or a typed number makes it jump. A page appears at once. The one exception is a poster's trip: a poster picked from a list travels to its place on the title's page, and back to its place in the list on the way out, while the page fades across under it. The fade takes 90 ms and the trip 90 to 160 ms, longer the farther the poster goes. One thing moves by itself: the strip of posters on the signed-out page, which goes by at 30px a second and waits under a pointer, a finger or the keyboard. On a touch screen the poster does not travel or fade in: the page appears at once. With "reduce motion" on, everything cuts and the strip stands still.

**Sound.** Four sounds, all short and quiet, made in code rather than played from files. Press: a low knock as a button goes down. Choose: a soft tap when picking in a choice. Tick: one per grade the knob passes, higher as the grade rises and firmer on each ten. Done: two rising notes on the page's main action. Pages change silently. One switch in Settings turns all sound off, and the choice is remembered. The sounds come in packs: Donguri, the usual one, Retro Console (square waves in steps), Fountain Pen (a scratch and a soft tone) and Porcelain (high tones that ring). A pack changes the voice and never the meaning: press stays low, choose soft, tick rising, done two rising notes or a run of them, and none is louder than Donguri's.

## Kind colours

The colour of a kind of media. Each family of kinds owns one zone of the colour wheel, and siblings sit inside the zone. (The app called these stamp colours; the stamp idea is retired.) They are web-safe hexes on purpose.

| Family | Kind | Token | Dark themes | Light theme |
| --- | --- | --- | --- | --- |
| Screen | Movie | `movie` | #ff9933 | #cc6600 |
| Screen | TV | `tv` | #ffcc33 | #996600 |
| Drawn | Anime | `anime` | #ff66cc | #cc3399 |
| Drawn | Manga | `manga` | #ff99cc | #cc6699 |
| Print | Book | `book` | #9999ff | #6666cc |
| Print | Comic | `comic` | #cc99ff | #9966cc |
| Audio | Music | `music` | #33cc99 | #009966 |
| Audio | Podcast | `podcast` | #33cccc | #009999 |
| Play | Game | `game` | #66cc33 | #339900 |

Use one for the kind word beside a title, and as the base hue of that kind's posters. In a table column the kind is plain text. It is a word, never a pill.

`tv` was a blue near `link` until 2026-12-18. It is yellow now, so no kind competes with link blue. It is the same hex as `grade-mid`; the two never meet, because grade colour lives on the knob alone.

**Tone.**

- Dark, Midnight and Forest: the bright colour as is.
- Light: the same colour one web-safe step deeper (each channel minus 0x33), repeated until it clears 3:1 on white: the last column above. Only TV's yellow needs two steps.
- Warm Paper: a little deeper again, since its ground is darker than white. These are not web-safe; `tokens.json` has them.
- On a solid fill, text is the dark surface colour in a dark theme and white in a light one.
- 3:1 covers marks and bold labels, which is what the kind word is. A kind name at body size and regular weight stays in ink, with a colour mark beside it.

**Room to grow.** A new kind joins its family's zone. A new family takes a wildcard.

| Slot | Dark themes | Light theme | Belongs to |
| --- | --- | --- | --- |
| Rose | #ff6699 | #cc3366 | Drawn |
| Violet | #cc66ff | #9933cc | Print |
| Sky | #33ccff | #0099cc | Audio |
| Lime | #99cc33 | #669900 | Play |
| Red | #ff6666 | #cc3333 | wildcard |
| Blue | #6699ff | #3366cc | wildcard |

## Posters

Every title wears a generated poster, unless Wikimedia Commons has its real poster or cover under an open license: that one covers the drawing, and About names its author and license. The generated one is drawn from the title, its kind, its year and its first two genres, and nothing else.

- **The title**, in capitals, centred on the sheet, in a face picked by its first genre. Whole words on balanced rows: a break after a colon, comma or dash is preferred, a row does not end on a small joining word ("of", "the", "and") if it can help it, and a word stands alone on a row only when the other ways would set the letters too small to read. So "MAD MAX: / FURY ROAD", not one word a row.
- **The face says the genre.** The first genre picks one of seven moods and the mood picks the face, always at its heaviest weight:

| Mood | Face | First genre |
| --- | --- | --- |
| Tender | Cormorant Garamond Bold Italic | romance, drama, slice-of-life, soap, lifestyle, musical, rnb, jazz, blues, visual-novel |
| Epic | Cinzel ExtraBold | fantasy, adventure, history, biography, war, western, classical, folk, gospel, world, rpg, country |
| Future | Jura Bold | sci-fi, mecha, technology, science, electronic, simulation, strategy, experimental, shooter, mmo |
| Dark | Antonio Bold | thriller, horror, crime, mystery, stealth, survival, metal, roguelike, punk |
| Playful | Quicksand Bold | comedy, family, casual, party, platformer, puzzle, rhythm, sandbox, variety, game-show, talk-show, reality, educational, reggae, latin, pop |
| Loud | Big Shoulders Display Black | action, superhero, sport, racing, fighting, rock, hip-hop, gaming |
| Plain | Josefin Sans Bold | documentary, news, society, business, health, arts, film-tv, tabletop, music, soundtrack, and any genre not listed |

- **The colour says the kind.** The ground is a deep tone of the kind colour and the letters a light, strong tone of the same hue. The first genre may move the hue by up to 18 degrees and a series by 8 more, so siblings stay apart: movie and TV, book and comic. A soft wash crosses the ground from one corner, the same on every title of a series, within 50 degrees of the kind's hue.
- **The mark says the kind too**, drawn quietly on the ground, a step lighter than it, never inside the letters. Siblings share a motif as they share a zone of the wheel: movie dots and TV lines; anime slashes and manga chevrons (the slashes folded); book upright bars and comic panels (the bars broken up); music rings and podcast arcs (the rings' upper halves); game squares. The marks grow from one side of the sheet, a different side for each decade, and take a hue halfway toward the second genre's.
- A title with no Latin letters is set in its own script and direction, as live text. Japanese and Chinese: columns, top to bottom, first column on the right. Korean: rows on a grid. Arabic and Hebrew: rows read right to left, words never broken. Cyrillic and Greek: upper-case rows. Traditional Mongolian is not handled yet. These keep the heavy face they have; only their colours follow the rules above.
- 2:3, `radius-0`. The seven faces are for posters and nothing else: poster letters are never UI copy, and UI copy is never set in a poster face.

## Pages and sizes

Nine pages: Home, Search, Title, Franchise, Shelf, Friends, You, Settings, Sign in. Search, Title, Shelf, Friends and You are drawn at both sizes; the rest reuse their parts.

**Desktop (1024 and up): spend the width.** The top bar carries the acorn and name, the search field, and Search, Shelf, Friends and your handle. It lines up with the page under it: the left column is 240 wide, the acorn starts at its `space-4` inset, and the search field starts where the main column's content starts. Under the bar the page is two or three columns, and every column carries information.

| Page | Left | Middle | Right |
|---|---|---|---|
| Search | Filters: type, year, genre, shelf | The table (title, type, year, length, genre, country, friends, status, yours) or the poster grid | The picked row, open: poster, status, progress, facts |
| Title | The infobox | Title and lead, the log as one band, then three columns: Seasons; Franchise and Your notes; Friends and more from the same creator | |
| Shelf | | Current as a table with a Log next button per row; Next and Complete as poster rows | Your year by type, your grades, longest on the shelf |
| Friends | | One row per thing a friend did, their grade beside yours | Who you follow, popular this week |
| You | | Counts, highest grades, recent log | By type, grades, top genres |

Rows are about 30px. Section headings sit on a `line-strong` rule with their "All n" link at the right end.

**Phone (under 640): one column, read top to bottom.** Navigation is a bar at the bottom: Search, Shelf, Friends, You, each a Phosphor icon over its word. The top bar holds only the name and your handle, or a back link.

- A list is rows 72px tall: a 40px poster, the title on up to two lines, one meta line, and the grade large at the right. A row in progress spans the poster's height: title at its top, progress bar at its foot, and a Log next button as tall as the poster.
- Controls are 40 to 44px tall. The page's main action is one full-width primary button. On a title it shares a block with the grade knob: the knob at 88px on the left with "Your grade" under it, progress and the button on the right.
- `space-4` gutters. Section headings and rules run the full width.
- On a title the infobox unpacks: poster beside the title, the log under it, then Seasons and About as full-width rows.

Between 640 and 1023 use the phone layout up to 640 wide, with the infobox back beside the lead from 720.

## Voice

Plain and literal, sentence case, no exclamation marks. Name the thing and the action: "Log next episode", "Add note", "Search titles". Status is one of four words: Next, Current, Complete, Archive. In Portuguese: Próximo, Atual, Completo, Arquivo; a rating is a "nota", so a note is an "anotação". Portuguese runs longer: look at a new control in both. Counts are numerals with their unit: "254 of 814 episodes", "86 min".

## Logo and icons

The mark is an acorn: an ink cap with a brim that overhangs and a stem that leans, over a nut filled with the accent pair. The name follows it in lower case in `text-wordmark`: donguri. `assets/Logos/donguri-acorn.svg` is the mark with the dark theme's colours written in; in a page, draw it inline so it takes `ink` and the accent pair from the theme. It is 22px in the top bar and holds down to 16. `assets/Logos/acorn.svg` is the outline acorn the app uses today, kept for reference. Icons come from Phosphor, regular weight, and only where they help: today that is the phone's bottom bar (magnifying-glass, books, users, user). No emoji.
