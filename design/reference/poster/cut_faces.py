"""Cuts the seven poster faces into the data a poster needs and nothing else: for each face, the outline and advance of every capital,
digit and mark a title can use, and the kerning between them. One JSON file per face, in faces/.

  {"name", "weight", "style", "cap": cap height, "glyphs": {char: [advance, outline]}, "kern": {"AV": -62, ...}}

Units are thousandths of the letter size. Outlines are absolute SVG paths with the baseline at y = 0 and y growing downward.
Kerning is read by shaping each pair and comparing with the two advances, so it is what a browser would set, whatever tables the font keeps it in.
An accented capital kerns as its plain letter: only plain pairs are stored.

  python3 cut_faces.py            # needs fonttools, brotli, uharfbuzz and the @fontsource packages named in FACES
"""
import json, os, unicodedata
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen

FS = 'node_modules/@fontsource/'   # run from a folder where the seven @fontsource packages are installed
OUT = 'faces/'
FACES = [  # mood, package, weight, style, name
    ('tender', 'cormorant-garamond', 700, 'italic', 'Cormorant Garamond Bold Italic'),
    ('epic', 'cinzel', 800, 'normal', 'Cinzel ExtraBold'),
    ('future', 'jura', 700, 'normal', 'Jura Bold'),
    ('dark', 'antonio', 700, 'normal', 'Antonio Bold'),
    ('playful', 'quicksand', 700, 'normal', 'Quicksand Bold'),
    ('loud', 'big-shoulders-display', 900, 'normal', 'Big Shoulders Display Black'),
    ('plain', 'josefin-sans', 700, 'normal', 'Josefin Sans Bold'),
]
PLAIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
MARKS = ':\'-.!,&?()/+";#*%'
ACCENTED = 'ÁÀÂÃÄÅÇÉÈÊËÍÌÎÏÑÓÒÔÕÖØÚÙÛÜÝÆŒ'


class PathPen(BasePen):
    """An outline as an absolute SVG path in thousandths of the letter size, y downward."""
    def __init__(self, glyphs, k):
        super().__init__(glyphs); self.k, self.out = k, []
    def p(self, pt): return f'{round(pt[0] * self.k)} {round(-pt[1] * self.k)}'
    def _moveTo(self, pt): self.out.append('M' + self.p(pt))
    def _lineTo(self, pt): self.out.append('L' + self.p(pt))
    def _qCurveToOne(self, a, b): self.out.append('Q' + self.p(a) + ' ' + self.p(b))
    def _curveToOne(self, a, b, c): self.out.append('C' + self.p(a) + ' ' + self.p(b) + ' ' + self.p(c))
    def _closePath(self): self.out.append('Z')
    def _endPath(self): self.out.append('Z')


def cut(mood, pkg, weight, style, name):
    path = f'{FS}{pkg}/files/{pkg}-latin-{weight}-{style}.woff2'
    font = TTFont(path); glyphs = font.getGlyphSet(); cmap = font.getBestCmap(); k = 1000 / font['head'].unitsPerEm
    font.flavor = None; raw = f'/tmp/{mood}.ttf'; font.save(raw)          # the shaper reads the plain font file
    shaper = hb.Font(hb.Face(open(raw, 'rb').read()))
    def advances(text):
        buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties(); hb.shape(shaper, buf, {'kern': True, 'liga': False})
        return [p.x_advance * k for p in buf.glyph_positions]
    out = {}
    for ch in PLAIN + MARKS + ACCENTED + ' ':
        if ord(ch) not in cmap: continue
        pen = PathPen(glyphs, k); glyphs[cmap[ord(ch)]].draw(pen)
        out[ch] = [round(advances(ch)[0]), ''.join(pen.out)]
    kern = {}
    pairable = [c for c in PLAIN + MARKS if c in out]
    for a in pairable:
        for b in pairable:
            both = advances(a + b)
            if len(both) != 2: continue
            d = round(sum(both) - out[a][0] - out[b][0])
            if abs(d) >= 5: kern[a + b] = d
    cap = round(font['OS/2'].sCapHeight * k) if getattr(font['OS/2'], 'sCapHeight', 0) else 700
    data = {'name': name, 'weight': weight, 'style': style, 'cap': cap, 'glyphs': out, 'kern': kern}
    os.makedirs(OUT, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    open(f'{OUT}{mood}.json', 'w').write(text)
    return name, len(out), len(kern), len(text.encode())

if __name__ == '__main__':
    import gzip
    total = gz = 0
    for f in FACES:
        name, n, pairs, size = cut(*f)
        z = len(gzip.compress(open(f'{OUT}{f[0]}.json', 'rb').read())); total += size; gz += z
        print(f'{name:34s} {n} glyphs  {pairs:4d} kerned pairs  {size / 1024:5.1f} KB  {z / 1024:4.1f} KB compressed')
    print(f'all seven: {total / 1024:.1f} KB, {gz / 1024:.1f} KB compressed')
