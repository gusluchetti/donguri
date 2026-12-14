// The donguri poster as decided so far: today's poster crossed with "Window". One halftone field,
// coloured two ways: over the ground it runs one way, inside the letters it runs the other.
// Genre colours and aged paper are on. Titles with no Latin letters are set in their own script and its own direction.
var Poster = (function () {
  var P = window.DonguriPoster, uid = 0;
  var NATIVE = '"Noto Sans JP", "Noto Sans KR", "Noto Sans Arabic", "Noto Sans Hebrew", "Hiragino Sans", "Yu Gothic", "Malgun Gothic", "Source Sans 3", sans-serif';
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function hasLatin(t) { return /[A-Za-z0-9]/.test(t.normalize('NFD')); }
  function isHanKana(t) { return /[\u3040-\u30ff\u3400-\u9fff]/.test(t); }
  function isHangul(t) { return /[\uac00-\ud7af]/.test(t); }
  function isRTL(t) { return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(t); }
  // n items split into k groups as evenly as possible, larger groups first
  function split(n, k) { var out = [], left = n; for (var i = 0; i < k; i++) { var m = Math.ceil(left / (k - i)); out.push(m); left -= m; } return out; }
  function glyph(ch, size, cx, cy, turn, sx, sy) {
    return '<text font-size="' + size.toFixed(1) + '" text-anchor="middle" dominant-baseline="central" transform="translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ') rotate(' + turn + ') scale(' + sx.toFixed(3) + ' ' + sy.toFixed(3) + ')">' + esc(ch) + '</text>';
  }

  // Hangul: written in rows, left to right. Characters on a grid, row heights in proportion to their size.
  function grid(title, W, H) {
    var chars = Array.from(title.replace(/\s+/g, '')), best = null, out = '';
    for (var r = 1; r <= Math.min(chars.length, 8); r++) {
      var rows = split(chars.length, r), sum = 0;
      rows.forEach(function (n) { sum += W / n; });
      var cost = Math.abs(Math.log(H / sum / 1.1));
      if (!best || cost < best.cost) best = { rows: rows, sy: H / sum, cost: cost };
    }
    var y = 0, k = 0;
    best.rows.forEach(function (n) {
      var size = W / n, rh = size * best.sy;
      for (var i = 0; i < n; i++, k++) out += glyph(chars[k], size * 1.07, (i + 0.5) * size, y + rh / 2, (P.hash(title + '~' + k) % 13) - 6, 1, best.sy);
      y += rh;
    });
    return out;
  }

  // Kana and han: set the traditional way, in columns read top to bottom, the first column on the right.
  function columns(title, W, H) {
    var chars = Array.from(title.replace(/\s+/g, '')), best = null, out = '';
    for (var c = 1; c <= Math.min(chars.length, 6); c++) {
      var cols = split(chars.length, c), sum = 0;
      cols.forEach(function (n) { sum += H / n; });
      var cost = Math.abs(Math.log(W / sum / 0.95));
      if (!best || cost < best.cost) best = { cols: cols, sx: W / sum, cost: cost };
    }
    var x = W, k = 0;
    best.cols.forEach(function (n) {
      var size = H / n, cw = size * best.sx;
      // the long-vowel mark and dashes lie along the column
      for (var i = 0; i < n; i++, k++) out += glyph(chars[k], size * 1.07, x - cw / 2, (i + 0.5) * size, ((P.hash(title + '~' + k) % 13) - 6) + (/[ー〜～—―]/.test(chars[k]) ? 90 : 0), best.sx, 1);
      x -= cw;
    });
    return out;
  }

  // Scripts written in words: rows stretched to the edges. Left-to-right scripts (Cyrillic, Greek) go upper case and may break inside a
  // word, as the Latin layout does. Right-to-left scripts (Arabic, Hebrew) keep their case and their words whole, because Arabic letters join;
  // the browser orders each row right to left, and the row leans as one piece instead of letter by letter.
  function rows(title, W, H, rtl) {
    var words = (rtl ? title : title.toUpperCase()).split(/\s+/).filter(Boolean), text = words.join(' '), letters = words.join(''), best = null, out = '';
    function consider(lines, penalty) {
      var rh = H / lines.length, cost = penalty;
      lines.forEach(function (l) { cost += Math.abs(Math.log(W / (l.length * 0.62 * rh * 1.36))) / lines.length; });
      if (!best || cost < best.cost) best = { lines: lines, cost: cost };
    }
    for (var r = 1; r <= 6; r++) {
      if (r <= words.length) {
        var lines = [], cur = '';
        words.forEach(function (w) {
          if (cur && lines.length < r - 1 && cur.length + 1 + w.length > (text.length / r) * 1.15) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
        });
        lines.push(cur);
        consider(lines, 0);
      }
      if (!rtl && r <= letters.length) {
        var at = 0;
        consider(split(letters.length, r).map(function (n) { at += n; return letters.slice(at - n, at); }), 0.2);
      }
    }
    var rowH = H / best.lines.length;
    best.lines.forEach(function (l, i) {
      // a row whose letters would be squeezed past 60% is set smaller, stretched tall by at most 1.7, and centred in what is left
      var size = Math.min(rowH * 1.36, W * 1.03 / (l.length * 0.62 * 0.6)), tall = Math.min(1.7, rowH * 1.36 / size), slack = (rowH * 1.36 - size * tall) * 0.36;
      var lean = rtl ? '' : ' rotate="' + Array.from(l).map(function (c, j) { return (P.hash(title + '~' + i + '~' + j) % 9) - 4; }).join(' ') + '"';
      var turn = rtl ? ' rotate(' + ((P.hash(title + '~' + i) % 5) - 2) + ' ' + (W / 2) + ' ' + (-rowH * 0.4 / tall).toFixed(1) + ')' : '';
      out += '<text transform="translate(0 ' + ((i + 1) * rowH - rowH * 0.05 - slack).toFixed(1) + ') scale(1 ' + tall.toFixed(3) + ')' + turn + '" x="' + (-0.015 * W).toFixed(1) + '" y="0" font-size="' + size.toFixed(1) + '" textLength="' + (W * 1.03).toFixed(1) + '" lengthAdjust="spacingAndGlyphs"' + lean + '>' + esc(l) + '</text>';
    });
    return out;
  }

  // work: {t, y, g}; kindHex: the title's kind colour.
  function draw(work, kindHex, w) {
    var s = P.posterSpec({ title: work.t, year: work.y, genre: work.g }, 'dark', kindHex, w, { aged: true, face: 'big-shoulders' });
    var id = 'poster-clip-' + uid++, W = s.width, H = s.height, h = P.hash(work.t);
    // clipPath takes shapes and text but no groups, so the font is set on the clipPath itself.
    var letters = hasLatin(work.t) ? '<path d="' + s.letters + '"/>' : isHanKana(work.t) ? columns(work.t, W, H) : isHangul(work.t) ? grid(work.t, W, H) : rows(work.t, W, H, isRTL(work.t));
    return '<span class="poster" style="background:' + s.ground + '" aria-hidden="true"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<path d="' + P.growDots(W, H, s.pitch, h ^ (1 << 19)) + '" fill="' + s.groundDots + '" style="mix-blend-mode:screen"/>' +
      '<clipPath id="' + id + '" style="font-family:' + NATIVE.replace(/"/g, '&quot;') + ';font-weight:900">' + letters + '</clipPath><g clip-path="url(#' + id + ')"><rect width="' + W + '" height="' + H + '" fill="' + s.ink + '"/><path d="' + s.dots + '" fill="' + s.lettersDots + '"/></g>' +
      '</svg><i style="background:' + s.gradient + '"></i></span>';
  }
  return { draw: draw };
})();
