// Poster letters as designed on 2026-12-19: a title in capitals, in a face picked by its first genre, centred on the sheet.
// Everything here is a pure function of the title, its genre, the sheet's size and the face's data (faces/<mood>.json):
// nothing is measured in the page, so it runs anywhere and can be tested as text.
var PosterLetters = (function () {
  // The first genre picks a mood, and the mood picks the face. Every genre the catalog knows is here once; an unknown one is plain.
  var MOODS = {
    tender: 'romance drama slice-of-life soap lifestyle musical rnb jazz blues visual-novel',
    epic: 'fantasy adventure history biography war western classical folk gospel world rpg country',
    future: 'sci-fi mecha technology science electronic simulation strategy experimental shooter mmo',
    dark: 'thriller horror crime mystery stealth survival metal roguelike punk',
    playful: 'comedy family casual party platformer puzzle rhythm sandbox variety game-show talk-show reality educational reggae latin pop',
    loud: 'action superhero sport racing fighting rock hip-hop gaming',
    plain: 'documentary news society business health arts film-tv tabletop music soundtrack'
  };
  var MOOD_OF = {};
  Object.keys(MOODS).forEach(function (m) { MOODS[m].split(' ').forEach(function (g) { MOOD_OF[g] = m; }); });
  function moodOf(genre) { return MOOD_OF[(genre || '').split(' ')[0]] || 'plain'; }

  // How a title sits on the sheet. Shares are of the sheet's width unless they say otherwise.
  var SET = {
    tracking: 0.03,    // extra space after every letter, as a share of the letter size
    lead: 1.1,         // baseline to baseline, as a share of the letter size
    margin: 0.09,      // clear space at each side
    tallest: 0.64,     // the most of the sheet's height the rows may take
    biggest: 0.32,     // the largest letter size
    smallest: 0.105,   // under this a way of breaking is dropped while a bigger one exists
    half: 0.5          // and a way under this share of the biggest way's size is always dropped
  };
  // How far a poster's colour may stray from its kind's own. `spread` and `tint` replace POSTER.spread (49) and POSTER.tint (25) in poster.ts.
  var COLOUR = {
    spread: 18,        // degrees of hue the first genre may move the kind's colour
    tint: 8,           // degrees a series may tint its titles
    wash: 50,          // the series wash sits within this many degrees of the kind's hue, either side
    marks: 0.5,        // the kind marks sit this far from the sheet's hue toward the second genre's
    letters: 1.2,      // the letters' chroma, times today's
    ground: 1.15       // the ground's chroma, times today's
  };
  var JOINING = /^(A|AN|AND|AT|BY|FOR|IN|OF|ON|OR|THE|TO)$/;

  // A title as the face can set it: capitals, plain quotes, and an accent dropped where the face has no such letter.
  function clean(face, title) {
    return title.toUpperCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').split('').map(function (ch) {
      if (ch === ' ' || face.glyphs[ch]) return ch;
      var plain = ch.normalize('NFD').charAt(0);
      return face.glyphs[plain] ? plain : '';
    }).join('').replace(/\s+/g, ' ').trim();
  }
  function plain(ch) { return ch.normalize('NFD').charAt(0); }
  // Each letter's place along a row, and the row's width, in letter sizes. An accented capital kerns as its plain letter.
  function run(face, text) {
    var x = 0, at = [];
    for (var i = 0; i < text.length; i++) {
      if (i) x += (face.kern[plain(text[i - 1]) + plain(text[i])] || 0) / 1000;
      at.push(x);
      x += face.glyphs[text[i]][0] / 1000 + SET.tracking;
    }
    return { at: at, width: x - (text.length ? SET.tracking : 0) };
  }

  // Break a title into rows of whole words. Every way of breaking it is tried, each at the largest size that fits the box.
  // A way that sets the letters under half the biggest way's size, or too small to read while a bigger way exists, is dropped; the best of the rest wins.
  // Bigger letters score higher. A way is marked down for a word alone on its row (in a title of three words or more), more so when every row is one word;
  // for rows of very different widths; and for a row that ends on a small joining word. A break after a colon, comma or dash is marked up.
  function rows(face, words, maxW, maxH, top, floor) {
    var n = words.length, space = face.glyphs[' '][0] / 1000 + SET.tracking, w = words.map(function (x) { return run(face, x).width; }), tried = [], biggest = 0;
    // past nine words there are too many ways to try: break wherever a row passes its share of the whole
    var ways = n <= 9 ? 1 << (n - 1) : 1, total = w.reduce(function (s, x) { return s + x + space; }, 0);
    for (var mask = 0; mask < ways; mask++) {
      var out = [], start = 0, width = 0, singles = 0, widest = 0, narrowest = Infinity, marks = 1;
      for (var i = 0; i < n; i++) {
        width += w[i] + (i > start ? space : 0);
        var ends = i === n - 1 || (n <= 9 ? (mask >> i) & 1 : width > total / Math.ceil(n / 3));
        if (!ends) continue;
        if (i === start) singles++;
        if (i < n - 1 && /[:,;-]$/.test(words[i])) marks *= 1.12;
        if (i < n - 1 && JOINING.test(words[i])) marks *= 0.9;
        widest = Math.max(widest, width); narrowest = Math.min(narrowest, width);
        out.push(words.slice(start, i + 1).join(' ')); start = i + 1; width = 0;
      }
      var size = Math.min(top, maxW / widest, maxH / (out.length * SET.lead)), alone = n >= 3 ? Math.pow(0.8, singles) * (singles === out.length ? 0.85 : 1) : 1;
      biggest = Math.max(biggest, size);
      tried.push({ size: size, rows: out, score: size * marks * alone * (0.8 + 0.2 * narrowest / widest) });
    }
    return tried.filter(function (x) { return x.size >= biggest * SET.half && x.size >= Math.min(biggest, floor); }).sort(function (x, y) { return y.score - x.score; })[0];
  }

  // A title set on a sheet w wide and h tall: the letter size, and each row with its text, its left edge and its baseline. The block is centred both ways.
  function set(face, title, w, h) {
    var text = clean(face, title);
    if (!text) return { size: 0, rows: [] };
    var best = rows(face, text.split(' '), w * (1 - 2 * SET.margin), h * SET.tallest, w * SET.biggest, w * SET.smallest), s = best.size, n = best.rows.length;
    var cap = face.cap / 1000 * s, first = (h - ((n - 1) * s * SET.lead + cap)) / 2 + cap;
    return { size: s, rows: best.rows.map(function (row, i) { var r = run(face, row); return { text: row, x: (w - r.width * s) / 2, y: first + i * s * SET.lead, at: r.at }; }) };
  }

  // The set title as one outline, for a path's `d`. Placing a letter is arithmetic on its points.
  function outline(face, placed) {
    var s = placed.size / 1000, d = '';
    placed.rows.forEach(function (row) {
      for (var i = 0; i < row.text.length; i++) {
        var ox = row.x + row.at[i] * placed.size, glyph = face.glyphs[row.text[i]];
        if (glyph) d += glyph[1].replace(/(-?\d+) (-?\d+)/g, function (_, x, y) { return (ox + x * s).toFixed(1) + ' ' + (row.y + y * s).toFixed(1); });
      }
    });
    return d;
  }

  var OK = /oklch\(([\d.]+) ([\d.]+) (\d+)\)/;
  function ok(l, c, h) { return 'oklch(' + l.toFixed(3) + ' ' + Math.min(c, 0.23).toFixed(3) + ' ' + Math.round((h % 360 + 360) % 360) + ')'; }
  function toward(from, to, share) { return from + (((to - from) % 360 + 540) % 360 - 180) * share; }
  // The sheet's colours on the dark theme, from the spec poster.ts returns once POSTER.spread and POSTER.tint are COLOUR's, and the hue of the kind's own colour.
  // The ground and letters keep the generator's lightness. The marks are drawn on the ground, a step lighter than it. The wash keeps its corner.
  function colours(spec, kindHue) {
    var g = OK.exec(spec.ground), i = OK.exec(spec.ink), chroma = +g[2] / 0.42, hue = +g[3], marksHue = toward(hue, +OK.exec(spec.screenFill)[3], COLOUR.marks);
    var w = /linear-gradient\((\d+)deg, oklch\([\d.]+ [\d.]+ (\d+)\)/.exec(spec.wash);
    return {
      ground: ok(+g[1], chroma * 0.42 * COLOUR.ground, hue),
      letters: ok(+i[1] + (COLOUR.letters - 1) * 0.12, chroma * 0.66 * COLOUR.letters, hue),
      marks: ok(+g[1] + 0.04, chroma * 0.4, marksHue),
      wash: w ? 'linear-gradient(' + w[1] + 'deg, ' + ok(0.47, 0.12, kindHue + (+w[2] / 180 - 1) * COLOUR.wash) + ', transparent 85%)' : ''
    };
  }
  return { MOODS: MOODS, SET: SET, COLOUR: COLOUR, moodOf: moodOf, clean: clean, set: set, outline: outline, colours: colours };
})();
if (typeof module !== 'undefined') module.exports = PosterLetters;
