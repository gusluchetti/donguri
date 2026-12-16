// Every part in every state, the knob across its grades, what moves, what sounds, and the poster's trip to try by hand.
(function () {
  var U = UI, root = document.getElementById('root'), A = TITLES[1];
  // every :hover, :active and :focus-visible rule gets a twin on a class, so the sheet shows the real rules standing still
  (function () {
    var map = [[':hover', '.is-hover'], [':active', '.is-active'], [':focus-visible', '.is-focus']], out = [];
    function walk(rules) {
      [].forEach.call(rules, function (r) {
        if (r.selectorText) map.forEach(function (m) { if (r.selectorText.indexOf(m[0]) >= 0) out.push(r.selectorText.split(m[0]).join(m[1]) + ' { ' + r.style.cssText + ' }'); });
        else if (r.cssRules) walk(r.cssRules);
      });
    }
    [].forEach.call(document.styleSheets, function (s) { try { walk(s.cssRules); } catch (e) { /* a sheet from another site cannot be read, and holds none of these rules */ } });
    var s = document.createElement('style'); s.textContent = out.join('\n'); document.head.appendChild(s);
  })();

  var none = '<span class="meta">No such state</span>';
  var PARTS = [
    ['Button', function (c, off) { return '<button class="btn ' + c + '"' + off + '>Add note</button>'; }],
    ['Main button', function (c, off) { return '<button class="btn primary ' + c + '"' + off + '>Log next</button>'; }],
    ['Choice', function (c, off) { return '<div class="seg" role="radiogroup" aria-label="View"><button role="radio" aria-checked="false" class="' + c + '"' + off + '>List</button><button role="radio" aria-checked="true"' + off + '>Posters</button></div>'; }],
    ['Field', function (c, off) { return '<input class="field ' + c + '" value="Spirited"' + off + ' aria-label="Search titles">'; }],
    ['Link', function (c, off) { return off ? none : '<a href="#" class="' + c + '">Spirited Away</a>'; }],
    ['Table row', function (c, off) {
      var focus = c === 'is-focus';   // focus lands on the link in a row, not on the row
      return off ? none : U.table([['Title', '', function (w) { return U.titleCell(w); }], ['Yours', 'num grade', function (w) { return w.seen; }]], [A], 'tight').replace('<tbody><tr>', '<tbody><tr class="' + (focus ? '' : c) + '">').replace('class="tc', 'class="' + (focus ? c + ' ' : '') + 'tc');
    }],
    ['Poster', function (c, off) { return off ? none : U.wall([A], 64, 9).replace('--cols:9', '--cols:1').replace('class="tile', 'class="tile ' + c); }],
    ['Grade knob', function (c, off) { return U.knob(87, !!off).replace('class="knob', 'class="knob ' + c); }]
  ];
  var STATES = [['Rest', '', ''], ['Hover', 'is-hover', ''], ['Pressed', 'is-active', ''], ['Focus', 'is-focus', ''], ['Disabled', '', ' disabled']];
  var MOVES = [['Hover', 'The colour changes at once.', 'None'], ['Press', 'A button sinks 1px and goes flat.', 'None'], ['Poster under the pointer', 'Lifts 2px off the page.', '80 ms'],
    ['Grade knob', 'Follows the hand. A click, a key or a typed number sweeps to its place.', '120 ms'], ['Poster trip', 'A picked poster travels to the title’s page and back, over a quick fade. Any other page appears at once.', '90 to 160 ms'],
    ['“Reduce motion” on', 'Everything cuts.', 'None']];
  var SOUNDS = [['press', 'Press', 'A button, on the way down. A low knock.'], ['choose', 'Choose', 'Picking in a choice. A soft tap.'], ['tick', 'Tick', 'Each grade the knob passes: higher as the grade rises, firmer on each ten.'], ['done', 'Done', 'The page’s main action. Two rising notes.']];
  var LIST = TITLES.slice(0, 5), shown = -1;

  root.innerHTML = '<div class="lab"><h1>States, motion and sound</h1><div><div class="sg"><div class="h"></div>' + STATES.map(function (s) { return '<div class="h">' + s[0] + '</div>'; }).join('') +
    PARTS.map(function (p) { return '<div class="rh">' + p[0] + '</div>' + STATES.map(function (s) { return '<div>' + p[1](s[1], s[2]) + '</div>'; }).join(''); }).join('') + '</div>' +
    '<div class="pair"><div><h2>What moves</h2>' + U.table([['What', '', function (r) { return r[0]; }], ['How', '', function (r) { return r[1]; }], ['Time', 'num', function (r) { return r[2]; }]], MOVES, 'tight') + '</div>' +
    '<div><div class="hrow"><h2>What sounds</h2><label class="check"><input type="checkbox" id="snd"> Sound on</label></div>' +
    U.table([['Sound', '', function (r) { return r[1]; }], ['When', '', function (r) { return r[2]; }], ['', 'act', function (r) { return '<button class="btn small" data-play="' + r[0] + '" aria-label="Play ' + r[1] + '">Play</button>'; }]], SOUNDS, 'tight') + '</div></div></div>' +
    '<div class="side"><div class="hrow"><h2>Between pages</h2><label class="check"><input type="checkbox" id="slow"> Five times slower</label></div><p class="meta">Tap a row, then Back.</p><div class="mscreen" id="ms"></div>' +
    '<h2>The knob by grade</h2><div class="dial">' + [null, 0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(function (v) { return '<figure>' + U.knob(v).replace(' tabindex="0"', ' aria-readonly="true"') + '<figcaption>' + (v == null ? 'Not graded' : v) + '</figcaption></figure>'; }).join('') + '</div></div></div>';

  var ms = document.getElementById('ms'), snd = document.getElementById('snd');
  function draw() {
    if (shown < 0) {
      ms.innerHTML = '<div class="mbar"><a href="#" class="brand">' + acorn() + '<span class="wm">donguri</span></a><span>gus</span></div>' + LIST.map(function (w, i) {
        return '<button class="mrow" data-i="' + i + '">' + U.poster(40, w) + '<span class="rb"><span class="rt1">' + U.esc(w.t) + '</span><span class="rm">' + U.kind(w) + ' · ' + (w.ye || w.y) + '</span></span>' + (w.seen ? '<b class="rg num">' + w.seen + '</b>' : '') + '</button>';
      }).join('');
    } else {
      var w = LIST[shown];
      ms.innerHTML = '<div class="mbar"><button class="mback">‹ Search</button><span>gus</span></div><div class="mtop">' + U.poster(124, w) + '<div><h1>' + U.esc(w.t) + '</h1><p class="meta">' + U.kind(w) + ' · ' + (w.ye || w.y) + (w.len ? '<br>' + w.len : '') + '<br>' + w.c + '</p></div></div>' +
        '<div class="mbody"><button class="btn primary">' + (w.prog ? 'Log next episode' : 'Add to shelf') + '</button><dl class="facts">' + [['Genre', w.g ? w.g.charAt(0).toUpperCase() + w.g.slice(1) : ''], ['Country', w.c], ['Length', w.len], ['Friends', w.fr + ' logged it']].filter(function (f) { return f[1]; }).map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl></div>';
    }
  }
  function poster(i) { return ms.querySelector(shown < 0 ? '[data-i="' + i + '"] .poster' : '.mtop .poster'); }
  // the poster's trip: name the picked poster on both sides so it travels; everything else on the small screen fades across
  function go(next) {
    var i = next < 0 ? shown : next, swap = function () { shown = next; draw(); };
    if (!document.startViewTransition) return swap();
    poster(i).style.viewTransitionName = 'poster';
    document.startViewTransition(function () { swap(); poster(i).style.viewTransitionName = 'poster'; });
  }
  ms.addEventListener('click', function (e) {
    e.preventDefault();
    var row = e.target.closest('.mrow');
    if (row) go(+row.dataset.i); else if (e.target.closest('.mback')) go(-1);
  });
  document.getElementById('slow').addEventListener('change', function (e) { document.documentElement.style.setProperty('--vt', e.target.checked ? '900ms' : '120ms'); });
  snd.checked = U.sound.on();
  snd.addEventListener('change', function () { U.sound.set(snd.checked); });
  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-play]');
    if (b) U.sound.play(b.dataset.play, 70);
    if (e.target.closest('.sg a')) e.preventDefault();
  });
  root.addEventListener('pointerdown', function (e) { if (e.target.closest('[data-play]')) e.stopPropagation(); });   // a Play button plays its own sound only
  draw(); U.wire();
})();
