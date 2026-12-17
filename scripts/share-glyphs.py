"""Writes src/features/profile/share-glyphs.json: the outlines the shared card's picture is set in.

The picture is drawn on the server without a font library (see share.picture.ts), so the letters
are kept as outlines, read from the packages the app already installs: Source Serif 4 at weight
500 for names and titles, with the accented Latin letters and the punctuation a title can have,
and Source Sans 3 at 400 for the labels, which are plain words. The picture is all lower case,
so no capitals are kept. Run again only when a face or a weight changes:

    pip install fonttools brotli && python scripts/share-glyphs.py
"""
import json

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

import unicodedata

FILES = "node_modules/@fontsource-variable/source-{0}/files/source-{0}-{1}-wght-normal.woff2"
# Face: its package, its weight, the subsets read, and the last letter kept.
FACES = {
    "serif": ("serif-4", 500, ["latin", "latin-ext"], 0x24F),
    "sans": ("sans-3", 400, ["latin"], 0x7E),
}
PUNCTUATION = range(0x2010, 0x2040)

out = {}
for name, (package, weight, subsets, last) in FACES.items():
    letters = {}
    for subset in subsets:
        font = instantiateVariableFont(TTFont(FILES.format(package, subset)), {"wght": weight})
        glyphs = font.getGlyphSet()
        for code, glyph in sorted(font.getBestCmap().items()):
            kept = 0x20 <= code <= last or (last > 0x7E and code in PUNCTUATION)
            if not kept or unicodedata.category(chr(code)) in ("Lu", "Cc", "Cf", "Zs") and code != 0x20:
                continue
            # Outlines with the baseline at 0 and y growing downward, as a picture counts.
            pen = SVGPathPen(glyphs, lambda v: str(round(v)))
            glyphs[glyph].draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
            letters[chr(code)] = [round(glyphs[glyph].width), pen.getCommands()]
    out[name] = {"em": font["head"].unitsPerEm, "glyphs": dict(sorted(letters.items()))}

with open("src/features/profile/share-glyphs.json", "w") as file:
    json.dump(out, file, ensure_ascii=False, separators=(",", ":"))
    file.write("\n")
