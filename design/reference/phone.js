(function () {
  var U = UI, S = TITLES[0];
  function shell(current, body, back) {
    return '<div class="phone"><header class="bar">' + (back ? '<a href="#" class="back">‹ ' + back + '</a>' : '<a href="#" class="brand">' + acorn() + '<span class="wm">donguri</span></a>') + '<a href="#" class="me">gus</a></header><div class="scroll">' + body + '</div>' +
      '<nav class="tabbar" aria-label="Main">' + ['Search', 'Shelf', 'Friends', 'You'].map(function (n) { return '<a href="#"' + (n === current ? ' aria-current="page"' : '') + '>' + ICONS[n] + '<span>' + n + '</span></a>'; }).join('') + '</nav></div>';
  }
  function row(w, right) {
    return '<a href="#" class="row' + (w.seen ? ' seen' : '') + '">' + U.poster(40, w) + '<span class="rb"><span class="rt1">' + U.esc(w.t) + '</span><span class="rm">' + U.kind(w) + ' · ' + (w.ye || w.y) + (w.len ? ' · ' + w.len : '') + '</span></span>' + (right != null ? right : (w.seen ? '<b class="rg num">' + w.seen + '</b>' : '')) + '</a>';
  }
  var searchTop = function (view) { return '<form class="q" onsubmit="return false"><input type="search" placeholder="Search 640k titles" aria-label="Search titles"></form>' + U.tabs([['All', null], ['Movies', null], ['TV', null], ['Anime', null], ['Games', null]], 'All') + '<div class="tools"><span class="count"><b class="num">640,112</b> titles</span>' + U.seg(['List', 'Posters'], view, 'View') + '</div>'; };
  var screens = {
    search: function () { return shell('Search', searchTop('List') + '<div class="rows">' + TITLES.slice(0, 9).map(function (w) { return row(w); }).join('') + '</div>'); },
    posters: function () { return shell('Search', searchTop('Posters') + '<div class="pad">' + U.wall(TITLES.slice(0, 9), 108, 3) + '</div>'); },
    title: function () {
      return shell('Search', '<div class="pad"><div class="top">' + U.poster(124, S) + '<div><h1>The Simpsons</h1><p class="meta">' + U.kind(S) + ' · 1989–<br>38 seasons · 814 episodes</p><p class="desc">American animated sitcom</p><p class="genres">' + ['Comedy', 'Animation', 'Sitcom'].map(function (g) { return '<a href="#">' + g + '</a>'; }).join(', ') + '</p></div></div>' +
        U.seg(['Planned', 'Watching', 'Finished', 'Dropped'], 'Watching', 'Status') + '<div class="lg"><div class="gk">' + U.knob(87) + '<span>Your grade</span></div><div class="lr"><p class="plabel"><b>Season 12, episode 6</b><span class="num">254 of 814</span></p>' + U.bar(31.2) +
        '<button class="btn primary block">Log next episode</button></div></div></div>' +
        '<div class="mh pad"><h2>Seasons</h2><a href="#" class="all">All 38</a></div><div class="rows tight">' + SEASONS.slice(9, 12).reverse().map(function (r) { return '<a href="#" class="srow"><span class="' + (r[2] === r[1] ? 'seen' : '') + '">Season ' + r[0] + '</span>' + U.bar(r[2] / r[1] * 100) + '<span class="num n">' + r[2] + ' of ' + r[1] + '</span><b class="num">' + r[3] + '</b></a>'; }).join('') + '</div>' +
        '<div class="mh pad"><h2>About</h2></div><div class="pad">' + U.facts(5) + '</div>', 'Search');
    },
    shelf: function () {
      var going = TITLES.filter(function (x) { return x.st === 'Watching' || x.st === 'Playing'; });
      return shell('Shelf', '<div class="pad"><h1>Your shelf</h1></div>' + U.tabs([['All', 250], ['Watching', 3], ['Planned', 23], ['Finished', 214]], 'All') +
        '<div class="mh pad"><h2>Watching and playing</h2></div><div class="rows">' + going.map(function (w) {
          return '<div class="row grow">' + U.poster(40, w) + '<span class="rb"><a href="#" class="rt1' + (w.seen ? ' seen' : '') + '">' + U.esc(w.t) + '</a><span class="rm">' + (w.prog ? w.prog[2] + ' · ' + w.prog[0] + ' of ' + w.prog[1] : 'Playing') + ' · ' + w.last + '</span>' + (w.prog ? U.bar(w.prog[0] / w.prog[1] * 100) : '') + '</span><button class="btn">' + (w.prog ? 'Log next' : 'Log') + '</button></div>';
        }).join('') + '</div><div class="mh pad"><h2>Finished</h2><a href="#" class="all">All 214</a></div><div class="pad">' + U.wall(SHELF_DONE.slice(0, 6), 108, 3) + '</div>');
    },
    friends: function () {
      var what = { finished: 'finished', graded: 'graded', started: 'started', planned: 'planned', dropped: 'dropped' };
      return shell('Friends', '<div class="pad"><h1>Friends</h1></div>' + U.tabs([['Everything', null], ['Finished', null], ['Grades', null], ['Plans', null]], 'Everything') + '<div class="rows">' + FEED.slice(0, 9).map(function (r) {
        var w = TITLES[r[3]];
        return '<div class="row">' + U.poster(40, w) + '<span class="rb"><span class="rt1"><a href="#">' + r[1] + '</a> ' + what[r[2]] + ' ' + U.link(w) + '</span><span class="rm">' + U.kind(w) + ' · ' + w.y + ' · ' + r[0] + (w.seen ? ' · yours ' + w.seen : '') + '</span></span>' + (r[4] !== '' ? '<b class="rg num">' + r[4] + '</b>' : '') + '</div>';
      }).join('') + '</div>');
    },
    you: function () {
      return shell('You', '<div class="pad"><h1>gus</h1><p class="meta">@gus.bsky.social · since 2024<br><a href="#">5 following</a> · <a href="#">7 followers</a></p>' +
        '<div class="stats">' + [['250', 'on the shelf'], ['214', 'finished'], ['81', 'average grade'], ['61', 'this year']].map(function (s) { return '<div><b class="num">' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('') + '</div></div>' +
        '<div class="mh pad"><h2>Highest grades</h2><a href="#" class="all">All 214</a></div><div class="pad">' + U.wall(SHELF_DONE.slice().sort(function (a, b) { return b.seen - a.seen; }).slice(0, 3), 108, 3) + '</div>' +
        '<div class="mh pad"><h2>By kind</h2></div><div class="pad">' + U.kinds([['movie', 121], ['tv', 38], ['anime', 44], ['game', 47]]) + '</div><div class="mh pad"><h2>Grades</h2></div><div class="pad">' + U.gradeChart(343, 130) + '</div>');
    }
  };
  // Phosphor, regular weight: magnifying-glass, books, users, user.
  var ICONS = PHOSPHOR;
  var NAMES = { search: 'Search', posters: 'Search, as posters', title: 'A title', shelf: 'Shelf', friends: 'Friends', you: 'You' };
  document.getElementById('root').innerHTML = '<div class="phones">' + PAGES.map(function (p) { return '<figure>' + screens[p]() + '<figcaption>' + NAMES[p] + '</figcaption></figure>'; }).join('') + '</div>';
  U.wire();
})();
