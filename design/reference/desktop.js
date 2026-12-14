(function () {
  var U = UI, S = TITLES[0];
  function top(current) {
    return '<header class="bar"><a href="#" class="brand">' + acorn() + '<span class="wm">donguri</span></a>' +
      '<form class="q" onsubmit="return false"><input type="search" placeholder="Search 640k titles" aria-label="Search titles"><button class="btn" type="button">Search</button><a href="#" class="rand">Random title</a></form>' +
      '<nav class="nav" aria-label="Main">' + ['Search', 'Shelf', 'Friends', 'gus'].map(function (n) { return '<a href="#"' + (n === current ? ' aria-current="page"' : '') + '>' + n + '</a>'; }).join('') + '</nav></header>';
  }
  function head(title, right) { return '<div class="ph"><h1>' + title + '</h1>' + (right || '') + '</div>'; }
  function filters() {
    return '<aside class="rail left"><h2>Kind</h2><ul class="checks">' + [['Movies', '340k'], ['TV', '120k'], ['Anime', '7k'], ['Games', '175k']].map(function (k) { return '<li><label><input type="checkbox" checked> ' + k[0] + '</label><span class="n num">' + k[1] + '</span></li>'; }).join('') + '</ul>' +
      '<h2>Year</h2><div class="range"><input class="field num" value="1927" aria-label="From year"><span>to</span><input class="field num" value="2026" aria-label="To year"></div>' +
      '<h2>Genre</h2><ul class="links">' + ['Adventure', 'Comedy', 'Drama', 'Family', 'Fantasy', 'Romance', 'Sandbox', 'Sci-fi', 'Thriller'].map(function (g) { return '<li><a href="#">' + g + '</a></li>'; }).join('') + '</ul>' +
      '<h2>Shelf</h2><ul class="checks">' + ['Any title', 'On my shelf', 'Not on my shelf'].map(function (s, i) { return '<li><label><input type="radio" name="sh"' + (i === 0 ? ' checked' : '') + '> ' + s + '</label></li>'; }).join('') + '</ul></aside>';
  }
  function preview() {
    return '<aside class="rail right preview"><div class="pv">' + U.poster(104, S) + '<div><h2><a href="#" class="seen">The Simpsons</a></h2><p class="meta">' + U.kind(S) + ' · 1989– · 814 episodes</p><p class="desc">American animated sitcom</p></div></div>' +
      U.seg(['Planned', 'Watching', 'Finished', 'Dropped'], 'Watching', 'Status') +
      '<p class="plabel"><b>Season 12, episode 6</b><span class="num">254 of 814</span></p>' + U.bar(31.2) +
      '<div class="actions"><button class="btn primary">Log next episode</button><button class="btn">Open</button></div>' + U.facts(7) + '</aside>';
  }
  var toolbar = function (view) { return '<div class="tools"><span class="count"><b class="num">640,112</b> titles</span><label class="sort">Sort <select><option>Most logged</option><option>Newest</option><option>Title</option></select></label>' + U.seg(['Table', 'Posters'], view, 'View') + '</div>'; };

  var pages = {
    search: function () {
      var cols = [['Title', '', function (r) { return U.titleCell(r); }], ['Type', '', function (r) { return KIND[r.k]; }], ['Year', 'num', function (r) { return r.ye || r.y; }], ['Length', 'num', function (r) { return r.len || '–'; }],
        ['Genre', '', function (r) { return r.g ? '<a href="#">' + r.g.charAt(0).toUpperCase() + r.g.slice(1) + '</a>' : '–'; }], ['Country', '', function (r) { return r.c; }], ['Friends', 'num', function (r) { return r.fr || '–'; }],
        ['Status', '', function (r) { return r.st || ''; }], ['Yours', 'num grade', function (r) { return r.seen || ''; }]];
      return top('Search') + '<div class="cols c3">' + filters() + '<main>' + toolbar('Table') + U.table(cols, TITLES, 'wide', 0) + '</main>' + preview() + '</div>';
    },
    posters: function () {
      return top('Search') + '<div class="cols c2l">' + filters() + '<main>' + toolbar('Posters') + U.wall(TITLES.concat(MORE.slice(0, 9)), 110, 9) + '</main></div>';
    },
    title: function () {
      var seasons = U.table([['Season', '', function (r) { return '<a href="#" class="' + (r[2] === r[1] ? 'seen' : '') + '">Season&nbsp;' + r[0] + '</a>'; }], ['Aired', 'num', function (r) { return r[4]; }], ['Episodes', 'num', function (r) { return r[1]; }],
        ['Watched', 'wbar', function (r) { return U.bar(r[2] / r[1] * 100) + '<span class="num">' + r[2] + '</span>'; }], ['Yours', 'num grade', function (r) { return r[3]; }]], SEASONS, 'tight');
      var fr = U.table([['Title', '', function (r) { return U.titleCell(r); }], ['Type', '', function (r) { return KIND[r.k]; }], ['Year', 'num', function (r) { return r.y; }], ['Yours', 'num grade', function (r) { return r.seen || ''; }]], FRANCHISE, 'tight');
      var friends = U.table([['Friend', '', function (r) { return '<a href="#">' + r[0] + '</a>'; }], ['Status', '', function (r) { return r[1]; }], ['Grade', 'num grade', function (r) { return r[2]; }]],
        [['ana', 'Finished', 90], ['kenji', 'Watching, S8', 94], ['bea', 'Planned', ''], ['lu', 'Dropped, S14', 61]], 'tight');
      var also = U.table([['Title', '', function (r) { return U.titleCell(r); }], ['Type', '', function (r) { return KIND[r.k]; }], ['Year', 'num', function (r) { return r.ye || r.y; }]],
        [T('Futurama', 'tv', 1999, { ye: '1999–', g: 'sci-fi' }), T('Disenchantment', 'tv', 2018, { ye: '2018–2023', g: 'fantasy' })], 'tight');
      return top('Search') + '<div class="cols c2l"><aside class="rail left"><div class="infobox"><b class="cap">The Simpsons</b>' + U.poster(190, S) + U.facts(7) + '<p class="src"><span class="qid">Q886</span><a href="#">IMDb</a><a href="#">TMDB</a><a href="#">Wikidata</a></p></div></aside>' +
        '<main><div class="hgroup"><h1>The Simpsons</h1><p class="meta">' + U.kind(S) + ' · 1989– · United States · 38 seasons · 814 episodes</p>' +
        '<p class="desc">American animated sitcom. ' + ['Comedy', 'Animation', 'Sitcom', 'Dark comedy'].map(function (g) { return '<a href="#">' + g + '</a>'; }).join(', ') + '</p></div>' +
        '<div class="logband">' + U.seg(['Planned', 'Watching', 'Finished', 'Dropped'], 'Watching', 'Status') + '<div class="lp"><p class="plabel"><b>Season 12, episode 6</b><span class="num">254 of 814 episodes</span></p>' + U.bar(31.2) + '</div>' +
        '<div class="lg"><span class="glabel">Grade</span>' + U.knob(87) + '</div><button class="btn primary">Log next episode</button><button class="btn">Add note</button></div>' +
        '<div class="split"><section><div class="mh"><h2>Seasons</h2><a href="#" class="all">All 38</a></div>' + seasons + '</section>' +
        '<section><div class="mh"><h2>Franchise</h2><a href="#" class="all">All 39</a></div>' + fr +
        '<div class="mh gap"><h2>Your notes</h2><a href="#" class="all">Add</a></div><ul class="notes"><li><span class="num">S8 E23</span> Homer’s Enemy. Best episode so far.</li><li><span class="num">S4 E12</span> Marge vs. the Monorail, again.</li></ul></section>' +
        '<section><div class="mh"><h2>Friends</h2><a href="#" class="all">All 4</a></div>' + friends + '<div class="mh gap"><h2>Also from Matt Groening</h2></div>' + also + '</section></div></main></div>';
    },
    shelf: function () {
      var going = TITLES.filter(function (x) { return x.st === 'Watching' || x.st === 'Playing'; });
      var cols = [['Title', '', function (r) { return U.titleCell(r); }], ['Type', '', function (r) { return KIND[r.k]; }], ['Where you are', '', function (r) { return r.prog ? r.prog[2] : 'Playing'; }],
        ['Progress', 'wbar', function (r) { return r.prog ? U.bar(r.prog[0] / r.prog[1] * 100) + '<span class="num">' + r.prog[0] + ' of ' + r.prog[1] + '</span>' : '–'; }], ['Last logged', '', function (r) { return r.last; }],
        ['Yours', 'num grade', function (r) { return r.seen || ''; }], ['', 'act', function (r) { return '<button class="btn small">' + (r.prog ? 'Log next' : 'Log session') + '</button>'; }]];
      var planned = TITLES.filter(function (x) { return x.st === 'Planned'; }).concat([T('Chrono Trigger', 'game', 1995), T('The Wire', 'tv', 2002)]);
      return top('Shelf') + '<div class="cols c2r"><main>' + head('Your shelf', U.seg(['Table', 'Posters'], 'Posters', 'View')) + U.tabs([['All', 250], ['Watching and playing', 3], ['Planned', 23], ['Finished', 214], ['Dropped', 9]], 'All') +
        '<div class="mh gap"><h2>Watching and playing</h2></div>' + U.table(cols, going, 'tight') +
        '<div class="mh gap"><h2>Planned</h2><a href="#" class="all">All 23</a></div>' + U.wall(planned, 84, 11) +
        '<div class="mh gap"><h2>Finished</h2><a href="#" class="all">All 214</a></div>' + U.wall(SHELF_DONE.slice(0, 11), 84, 11) + '</main>' +
        '<aside class="rail right"><h2>This year</h2><p class="big"><b class="num">61</b> titles logged, average grade <b class="num">81</b></p>' + U.kinds([['movie', 28], ['tv', 9], ['anime', 11], ['game', 13]]) +
        '<h2>Your grades</h2>' + U.gradeChart(248, 120) + '<h2>Longest on the shelf</h2><ul class="mini">' + planned.slice(0, 4).map(function (p, i) { return '<li>' + U.link(p) + '<span class="n">' + ['3 years', '2 years', '14 months', '11 months'][i] + '</span></li>'; }).join('') + '</ul></aside></div>';
    },
    friends: function () {
      var what = { finished: 'Finished', graded: 'Graded', started: 'Started', planned: 'Planned', dropped: 'Dropped' };
      var cols = [['When', 'when', function (r) { return r[0]; }], ['Friend', '', function (r) { return '<a href="#">' + r[1] + '</a>'; }], ['Did', '', function (r) { return what[r[2]]; }], ['Title', '', function (r) { return U.titleCell(TITLES[r[3]]); }],
        ['Type', '', function (r) { return KIND[TITLES[r[3]].k]; }], ['Year', 'num', function (r) { return TITLES[r[3]].y; }], ['Theirs', 'num grade', function (r) { return r[4]; }], ['Yours', 'num grade', function (r) { return TITLES[r[3]].seen || ''; }],
        ['', 'act', function (r) { return TITLES[r[3]].st ? '' : '<button class="btn small">Plan</button>'; }]];
      return top('Friends') + '<div class="cols c2r"><main>' + head('Friends', '') + U.tabs([['Everything', null], ['Finished', null], ['Grades', null], ['Plans', null]], 'Everything') + U.table(cols, FEED, 'wide') + '</main>' +
        '<aside class="rail right"><h2>Following</h2>' + U.table([['Friend', '', function (r) { return '<a href="#">' + r[0] + '</a>'; }], ['Titles', 'num', function (r) { return r[1].toLocaleString('en'); }]], FRIENDS, 'tight') +
        '<form class="add" onsubmit="return false"><input class="field" placeholder="Bluesky handle" aria-label="Bluesky handle"><button class="btn">Follow</button></form>' +
        '<h2>Popular with friends this week</h2>' + U.wall([TITLES[4], TITLES[1], TITLES[13]], 84, 3) + '</aside></div>';
    },
    you: function () {
      var log = FEED.slice(0, 8).map(function (r, i) { return [['today', 'yesterday', '2 days', '4 days', 'last week', 'last week', '2 weeks', '3 weeks'][i], ['Logged S12 E6', 'Logged a session', 'Finished', 'Graded', 'Logged S2 E4', 'Finished', 'Planned', 'Finished'][i], [0, 2, 14, 13, 6, 1, 10, 5][i]]; });
      return top('gus') + '<div class="cols c2r"><main><div class="who"><h1>gus</h1><p class="meta">@gus.bsky.social · on donguri since 2024 · <a href="#">5 following</a> · <a href="#">7 followers</a></p></div>' +
        '<div class="stats">' + [['250', 'titles on the shelf'], ['214', 'finished'], ['81', 'average grade'], ['61', 'logged this year']].map(function (s) { return '<div><b class="num">' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('') + '</div>' +
        '<div class="mh gap"><h2>Highest grades</h2><a href="#" class="all">All 214</a></div>' + U.wall(SHELF_DONE.slice().sort(function (a, b) { return b.seen - a.seen; }).slice(0, 11), 84, 11) +
        '<div class="mh gap"><h2>Recent log</h2><a href="#" class="all">Everything</a></div>' + U.table([['When', 'when', function (r) { return r[0]; }], ['What', '', function (r) { return r[1]; }], ['Title', '', function (r) { return U.titleCell(TITLES[r[2]]); }],
          ['Type', '', function (r) { return KIND[TITLES[r[2]].k]; }], ['Yours', 'num grade', function (r) { return TITLES[r[2]].seen || ''; }]], log, 'tight') + '</main>' +
        '<aside class="rail right"><h2>By kind</h2>' + U.kinds([['movie', 121], ['tv', 38], ['anime', 44], ['game', 47]]) + '<h2>Grades</h2>' + U.gradeChart(248, 120) + '<h2>Most logged genres</h2><ul class="mini">' + [['Sci-fi', 41], ['Drama', 38], ['Adventure', 33], ['Comedy', 29]].map(function (g) { return '<li><a href="#">' + g[0] + '</a><span class="n num">' + g[1] + '</span></li>'; }).join('') + '</ul></aside></div>';
    }
  };
  document.getElementById('root').innerHTML = '<div class="desk">' + pages[PAGE]() + '</div>';
  U.wire();
})();
