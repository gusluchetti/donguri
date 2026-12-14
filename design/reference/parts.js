// Sample content and the parts every page is built from. Titles and their facts are real; shelves, grades, friends and notes are invented.
var KIND = { movie: 'Movie', tv: 'TV', anime: 'Anime', game: 'Game' };
function T(t, k, y, o) { o = o || {}; o.t = t; o.k = k; o.y = y; return o; }
var TITLES = [
  T('The Simpsons', 'tv', 1989, { ye: '1989–', len: '814 ep', g: 'comedy', c: 'USA', fr: 3, seen: 87, st: 'Watching', prog: [254, 814, 'S12 E6'], last: '2 days ago' }),
  T('Spirited Away', 'anime', 2001, { len: '125 min', g: 'fantasy', c: 'Japan', fr: 4, seen: 96, st: 'Finished' }),
  T('Minecraft', 'game', 2011, { len: '', g: 'sandbox', c: 'Sweden', fr: 5, seen: 90, st: 'Playing', last: 'yesterday' }),
  T('Game of Thrones', 'tv', 2011, { ye: '2011–2019', len: '73 ep', g: 'fantasy', c: 'USA', fr: 2, seen: 71, st: 'Finished' }),
  T('Fullmetal Alchemist: Brotherhood', 'anime', 2009, { ye: '2009–2010', len: '64 ep', g: 'adventure', c: 'Japan', fr: 3, seen: 98, st: 'Finished' }),
  T('Jaws', 'movie', 1975, { len: '124 min', g: 'thriller', c: 'USA', fr: 2, seen: 84, st: 'Finished' }),
  T('Twin Peaks', 'tv', 1990, { ye: '1990–1991', len: '30 ep', g: 'drama', c: 'USA', fr: 2, st: 'Watching', prog: [12, 30, 'S2 E4'], last: 'last week' }),
  T('The Legend of Zelda: Breath of the Wild', 'game', 2017, { len: '', g: 'adventure', c: 'Japan', fr: 5, seen: 95, st: 'Finished' }),
  T('Madagascar', 'movie', 2005, { len: '86 min', g: 'family', c: 'USA', fr: 1 }),
  T('Titanic', 'movie', 1997, { len: '194 min', g: 'romance', c: 'USA', fr: 2 }),
  T('Cowboy Bebop', 'anime', 1998, { ye: '1998–1999', len: '26 ep', g: 'sci-fi', c: 'Japan', fr: 4, st: 'Planned' }),
  T('Hollow Knight', 'game', 2017, { len: '', g: 'adventure', c: 'Australia', fr: 4, st: 'Planned' }),
  T('Forrest Gump', 'movie', 1994, { len: '142 min', g: 'drama', c: 'USA', fr: 1 }),
  T('Akira', 'anime', 1988, { len: '124 min', g: 'sci-fi', c: 'Japan', fr: 3, seen: 91, st: 'Finished' }),
  T('Seven Samurai', 'movie', 1954, { len: '207 min', g: 'drama', c: 'Japan', fr: 1, seen: 93, st: 'Finished' }),
  T('SpongeBob SquarePants', 'tv', 1999, { ye: '1999–', len: '330 ep', g: 'comedy', c: 'USA', fr: 1 }),
  T('The Fox and the Hound', 'movie', 1981, { len: '83 min', g: 'family', c: 'USA', fr: 0 }),
  T('Tetris', 'game', 1984, { len: '', c: 'Soviet Union', fr: 2, seen: 88, st: 'Finished' })
];
var MORE = [T('Alien', 'movie', 1979, { g: 'sci-fi', seen: 92 }), T('Blade Runner', 'movie', 1982, { g: 'sci-fi', seen: 89 }), T('Toy Story', 'movie', 1995, { g: 'family', seen: 85 }),
  T('The Godfather', 'movie', 1972, { g: 'drama', seen: 94 }), T('Casablanca', 'movie', 1942, { g: 'romance', seen: 86 }), T('Princess Mononoke', 'anime', 1997, { g: 'fantasy', seen: 93 }),
  T('Portal', 'game', 2007, { seen: 91 }), T('Chrono Trigger', 'game', 1995, { g: 'adventure', seen: 97 }), T('The Wire', 'tv', 2002, { g: 'drama', seen: 95 }), T('Psycho', 'movie', 1960, { g: 'thriller', seen: 88 })];
var SHELF_DONE = TITLES.filter(function (x) { return x.st === 'Finished'; }).concat(MORE);
var FRANCHISE = [T('The Simpsons', 'tv', 1989, { g: 'comedy', seen: 87 }), T('The Simpsons: Bart vs. the Space Mutants', 'game', 1991), T('The Simpsons: Bart vs. the World', 'game', 1991),
  T('Bart Simpson’s Escape from Camp Deadly', 'game', 1991), T('Krusty’s Fun House', 'game', 1992)];
var FACTS = [['Creator', 'Matt Groening'], ['Music', 'Alf Clausen'], ['Developer', 'James L. Brooks, Sam Simon'], ['Studio', 'Gracie Films, 20th Television'], ['Network', 'Fox Broadcasting Company'], ['Country', 'United States'], ['Language', 'English']];
var SEASONS = [[1, 13, 13, 84, '1989–1990'], [2, 22, 22, 88, '1990–1991'], [3, 24, 24, 93, '1991–1992'], [4, 22, 22, 96, '1992–1993'], [5, 22, 22, 95, '1993–1994'], [6, 25, 25, 94, '1994–1995'],
  [7, 25, 25, 93, '1995–1996'], [8, 25, 25, 92, '1996–1997'], [9, 25, 25, 84, '1997–1998'], [10, 23, 23, 78, '1998–1999'], [11, 22, 22, 72, '1999–2000'], [12, 21, 6, '', '2000–2001'], [13, 22, 0, '', '2001–2002'], [14, 22, 0, '', '2002–2003'], [15, 22, 0, '', '2003–2004'], [16, 21, 0, '', '2004–2005']];
var FRIENDS = [['ana', 412], ['kenji', 1290], ['rafa', 87], ['lu', 233], ['bea', 640]];
var FEED = [['12 min ago', 'kenji', 'finished', 4, 97], ['1 h ago', 'ana', 'graded', 1, 90], ['3 h ago', 'lu', 'started', 6, ''], ['5 h ago', 'bea', 'finished', 13, 88], ['yesterday', 'rafa', 'planned', 10, ''],
  ['yesterday', 'kenji', 'graded', 7, 99], ['yesterday', 'ana', 'dropped', 3, 40], ['2 days ago', 'bea', 'finished', 5, 79], ['2 days ago', 'lu', 'graded', 2, 85], ['3 days ago', 'kenji', 'started', 0, ''],
  ['3 days ago', 'ana', 'finished', 14, 95], ['4 days ago', 'rafa', 'graded', 9, 62], ['5 days ago', 'bea', 'planned', 11, ''], ['last week', 'lu', 'finished', 17, 80]];
// How many titles got each grade, 0 to 100: per-ten totals spread over their grades, with a pull toward fives and tens.
var GRADES = (function () {
  var tens = [0, 1, 1, 3, 6, 11, 22, 48, 71, 51], out = [];
  tens.forEach(function (total, b) {
    var from = b * 10, to = b === 9 ? 100 : from + 9, w = [], sum = 0, left = total;
    for (var g = from; g <= to; g++) { var x = 1 + (g % 5 === 0 ? 1.4 : 0) + (DonguriPoster.hash('g' + g) % 7) / 5; w.push(x); sum += x; }
    var part = w.map(function (x) { return Math.floor(total * x / sum); });
    part.forEach(function (n) { left -= n; });
    w.map(function (x, i) { return [total * x / sum - part[i], i]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, left).forEach(function (r) { part[r[1]]++; });
    out = out.concat(part);
  });
  return out;
})();

var UI = (function () {
  var cs = getComputedStyle(document.body);
  function tok(n) { return cs.getPropertyValue('--' + n).trim(); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function poster(w, work) { return Poster.draw(work, tok(work.k), w); }
  function link(w) { return '<a href="#" class="' + (w.seen ? 'seen' : '') + '">' + esc(w.t) + '</a>'; }
  function kind(w) { return '<span class="kind k-' + w.k + '">' + KIND[w.k] + '</span>'; }
  function titleCell(w) { return '<a href="#" class="tc' + (w.seen ? ' seen' : '') + '">' + poster(20, w) + '<span>' + esc(w.t) + '</span></a>'; }
  function bar(pct) { return '<span class="pbar" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct.toFixed(1) + '%"></i></span>'; }
  function seg(items, on, label) { return '<div class="seg" role="radiogroup" aria-label="' + label + '">' + items.map(function (s) { return '<button role="radio" aria-checked="' + (s === on) + '">' + s + '</button>'; }).join('') + '</div>'; }
  function tabs(items, on) { return '<div class="tabs" role="tablist">' + items.map(function (t) { return '<button role="tab" aria-selected="' + (t[0] === on) + '">' + t[0] + (t[1] != null ? ' <span class="n">' + t[1] + '</span>' : '') + '</button>'; }).join('') + '</div>'; }
  // cols: [heading, class, cell(row, index)]
  function table(cols, rows, cls, picked) {
    return '<table class="rt ' + (cls || '') + '"><thead><tr>' + cols.map(function (c) { return '<th class="' + c[1] + '">' + c[0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, i) { return '<tr' + (i === picked ? ' class="picked"' : '') + '>' + cols.map(function (c) { return '<td class="' + c[1] + '">' + c[2](r, i) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  function wall(list, w, cols) {
    return '<div class="wall" style="--cols:' + cols + '">' + list.map(function (x) {
      return '<a href="#" class="tile' + (x.seen ? ' seen' : '') + '">' + poster(w, x) + '<span class="tt">' + esc(x.t) + '</span><span class="tk"><span>' + (cols >= 9 ? x.y : KIND[x.k] + ' · ' + x.y) + '</span>' + (x.seen ? '<b class="num">' + x.seen + '</b>' : '') + '</span></a>';
    }).join('') + '</div>';
  }
  function facts(n) { return '<dl class="facts">' + FACTS.slice(0, n || 5).map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl>'; }
  // The grade control: a coin you turn. Its ring fills to the grade; its face takes the grade's colour and carries the number. knob(null) is a title not graded yet.
  var KNOB_ARC = 'M8.73 39.27A21.6 21.6 0 1 1 39.27 39.27';
  function knob(v, off) {
    var none = v == null;
    return '<div class="knob' + (none ? ' none' : '') + '" role="slider" aria-label="Your grade" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + (none ? 0 : v) + '"' + (none ? ' aria-valuetext="Not graded"' : '') + (off ? ' aria-disabled="true"' : ' tabindex="0"') + ' style="--v:' + (none ? 0 : v) + '">' +
      '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="trk" d="' + KNOB_ARC + '"/><path class="val" pathLength="100" d="' + KNOB_ARC + '"/></svg><i class="face"></i><b class="n num' + (v === 100 ? ' w' : '') + '">' + (none ? '–' : v) + '</b></div>';
  }
  // Sounds are made here, not played from files: four short, quiet ones. One switch turns them all off and is remembered.
  var sound = (function () {
    var ctx, last = 0;
    function on() { try { return localStorage.getItem('donguri-sound') !== 'off'; } catch (e) { return true; } }
    function set(v) { try { localStorage.setItem('donguri-sound', v ? 'on' : 'off'); } catch (e) {} }
    function note(from, to, ms, vol, wait) {
      var t = ctx.currentTime + (wait || 0), end = t + ms / 1000, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = from < 300 ? 'sine' : 'triangle'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, end);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(end + 0.01);
    }
    var KINDS = {
      press: function () { note(190, 110, 45, 0.16); },
      choose: function () { note(540, 500, 32, 0.09); },
      tick: function (v) { var ten = v % 10 === 0; note(620 + 7 * v, 560 + 7 * v, ten ? 26 : 14, ten ? 0.08 : 0.045); },
      done: function () { note(660, 660, 70, 0.1); note(990, 990, 110, 0.1, 0.07); }
    };
    function play(kind, v) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !on()) return;
      ctx = ctx || new AC();
      if (ctx.state === 'suspended') ctx.resume();
      if (kind === 'tick') { if (ctx.currentTime - last < 0.016) return; last = ctx.currentTime; }
      KINDS[kind](v);
    }
    return { play: play, on: on, set: set };
  })();
  // Grades as two lines on one axis: the average per grade across each ten, strong and lightly rounded, over the count at each exact grade.
  function gradeChart(W, H) {
    var padL = 4, padR = 4, top = 6, base = H - 16, max = Math.max.apply(null, GRADES);
    function x(g) { return padL + g / 100 * (W - padL - padR); }
    function y(n) { return base - n / max * (base - top); }
    var exact = GRADES.map(function (n, g) { return (g ? 'L' : 'M') + x(g).toFixed(1) + ' ' + y(n).toFixed(1); }).join('');
    var tens = [], trend = '';
    for (var b = 0; b < 10; b++) { var to = b === 9 ? 100 : b * 10 + 9, sum = 0; for (var g = b * 10; g <= to; g++) sum += GRADES[g]; tens.push([(b * 10 + to) / 2, sum / (to - b * 10 + 1)]); }
    var P = tens.map(function (t) { return [x(t[0]), y(t[1])]; });
    // rounded a little: each stretch bends toward its neighbours by 0.6 of a full curve, and never dips under the axis
    P.forEach(function (p, i) {
      if (!i) { trend = 'M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1); return; }
      var a = P[i - 1], a0 = P[i - 2] || a, b1 = P[i + 1] || p, k = 0.6 / 6;
      trend += 'C' + (a[0] + (p[0] - a0[0]) * k).toFixed(1) + ' ' + Math.min(base, a[1] + (p[1] - a0[1]) * k).toFixed(1) + ' ' + (p[0] - (b1[0] - a[0]) * k).toFixed(1) + ' ' + Math.min(base, p[1] - (b1[1] - a[1]) * k).toFixed(1) + ' ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    });
    var ticks = [0, 20, 40, 60, 80, 100].map(function (g) { return '<text x="' + x(g).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="' + (g === 0 ? 'start' : g === 100 ? 'end' : 'middle') + '">' + g + '</text>'; }).join('');
    return '<figure class="gchart" tabindex="0" role="img" aria-label="Your grades from 0 to 100. Most titles sit between 70 and 95; the most common grade is ' + GRADES.indexOf(max) + '." data-w="' + W + '" data-h="' + H + '">' +
      '<figcaption><span><i class="k1"></i>Average across each ten</span><span><i class="k2"></i>Titles at each grade</span></figcaption>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '"><path class="axis" d="M' + padL + ' ' + (base + 0.5) + 'H' + (W - padR) + '"/>' + ticks +
      '<path class="exact" d="' + exact + '"/><path class="trend" d="' + trend + '"/>' + tens.map(function (t) { return '<circle class="tdot" cx="' + x(t[0]).toFixed(1) + '" cy="' + y(t[1]).toFixed(1) + '" r="2.5"/>'; }).join('') +
      '<path class="hair" d="M0 ' + top + 'V' + base + '" style="display:none"/><circle class="hdot" r="3.5" style="display:none"/></svg><output class="tip" hidden></output></figure>';
  }
  // Crosshair and readout for every grade chart on the page: the pointer picks a grade, never a line. Arrow keys do the same.
  function wire() {
    // every knob turns: drag around it, arrow keys (Shift for tens), or type a number
    Array.prototype.forEach.call(document.querySelectorAll('.knob[tabindex]'), function (el) {
      var n = el.querySelector('.n'), typed = '', typedAt = 0;
      function now() { return el.classList.contains('none') ? -1 : +el.getAttribute('aria-valuenow'); }
      function set(v) {
        v = Math.max(0, Math.min(100, Math.round(v)));
        if (v === now()) return;
        el.classList.remove('none'); el.removeAttribute('aria-valuetext'); el.style.setProperty('--v', v); el.setAttribute('aria-valuenow', v);
        n.textContent = v; n.classList.toggle('w', v === 100); sound.play('tick', v);
      }
      // where the pointer sits around the centre, as a grade; the open quarter at the bottom snaps to the nearer end
      function at(e) {
        var r = el.getBoundingClientRect(), a = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180 / Math.PI, t = ((a - 135) % 360 + 360) % 360;
        return t <= 270 ? t / 2.7 : t < 315 ? 100 : 0;
      }
      el.addEventListener('pointerdown', function (e) { el.setPointerCapture(e.pointerId); set(at(e)); });
      el.addEventListener('pointermove', function (e) { if (!el.hasPointerCapture(e.pointerId)) return; el.classList.add('held'); var v = at(e); if (now() < 0 || Math.abs(v - now()) < 55) set(v); });
      ['pointerup', 'pointercancel'].forEach(function (ev) { el.addEventListener(ev, function () { el.classList.remove('held'); }); });
      el.addEventListener('keydown', function (e) {
        var k = e.key, step = e.shiftKey ? 10 : 1, v = Math.max(0, now());
        if (k === 'ArrowUp' || k === 'ArrowRight') set(v + step);
        else if (k === 'ArrowDown' || k === 'ArrowLeft') set(v - step);
        else if (k === 'PageUp') set(v + 10);
        else if (k === 'PageDown') set(v - 10);
        else if (k === 'Home') set(0);
        else if (k === 'End') set(100);
        else if (/^\d$/.test(k)) { var t = Date.now(); typed = (t - typedAt < 900 ? typed : '') + k; typedAt = t; set(+typed.slice(-3)); }
        else return;
        e.preventDefault();
      });
    });
    document.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.btn:not(.primary), .seg button');
      if (b && !b.disabled) sound.play(b.classList.contains('btn') ? 'press' : 'choose');
    });
    document.addEventListener('click', function (e) { var b = e.target.closest('.btn.primary'); if (b && !b.disabled) sound.play('done'); });
    Array.prototype.forEach.call(document.querySelectorAll('.gchart'), function (fig) {
      var W = +fig.dataset.w, H = +fig.dataset.h, svg = fig.querySelector('svg'), hair = fig.querySelector('.hair'), dot = fig.querySelector('.hdot'), tip = fig.querySelector('.tip'), at = 87;
      var max = Math.max.apply(null, GRADES), base = H - 16;
      function show(g) {
        at = Math.max(0, Math.min(100, g));
        var px = 4 + at / 100 * (W - 8), py = base - GRADES[at] / max * (base - 6), b = Math.min(9, Math.floor(at / 10)), to = b === 9 ? 100 : b * 10 + 9, sum = 0;
        for (var i = b * 10; i <= to; i++) sum += GRADES[i];
        hair.style.display = dot.style.display = ''; hair.setAttribute('transform', 'translate(' + px.toFixed(1) + ' 0)'); dot.setAttribute('cx', px.toFixed(1)); dot.setAttribute('cy', py.toFixed(1));
        tip.hidden = false; tip.textContent = '';
        var strong = document.createElement('b'); strong.textContent = GRADES[at] + (GRADES[at] === 1 ? ' title' : ' titles');
        tip.appendChild(strong); tip.appendChild(document.createTextNode(' graded ' + at + ' · ' + (sum / (to - b * 10 + 1)).toFixed(1) + ' a grade from ' + b * 10 + ' to ' + to));
      }
      function hide() { hair.style.display = dot.style.display = 'none'; tip.hidden = true; }
      svg.addEventListener('pointermove', function (e) { var r = svg.getBoundingClientRect(); show(Math.round(((e.clientX - r.left) / r.width * W - 4) / (W - 8) * 100)); });
      svg.addEventListener('pointerleave', hide);
      fig.addEventListener('focus', function () { show(at); });
      fig.addEventListener('blur', hide);
      fig.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); } });
    });
  }
  function kinds(counts) {
    var max = Math.max.apply(null, counts.map(function (c) { return c[1]; }));
    return '<dl class="kinds">' + counts.map(function (c) { return '<div><dt class="k-' + c[0] + '">' + KIND[c[0]] + (c[0] === 'tv' || c[0] === 'anime' ? '' : 's') + '</dt><dd><i class="b-' + c[0] + '" style="width:' + (c[1] / max * 100).toFixed(0) + '%"></i><span class="num">' + c[1] + '</span></dd></div>'; }).join('') + '</dl>';
  }
  return { tok: tok, esc: esc, poster: poster, link: link, kind: kind, titleCell: titleCell, bar: bar, seg: seg, tabs: tabs, table: table, wall: wall, facts: facts, knob: knob, sound: sound, gradeChart: gradeChart, wire: wire, kinds: kinds };
})();
