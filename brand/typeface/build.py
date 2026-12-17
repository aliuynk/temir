#!/usr/bin/env python3
"""
Builds Temir Bengü from its strokes.

  python build.py [Light Regular Medium Bold]

Writes dist/TemirBengu-<Weight>.woff2 and .ttf, and dist/bengu-<weight>.json: the outline
and the carving strokes of every glyph, which the site uses to draw letters on screen stroke
by stroke.

Needs: fonttools, brotli, skia-pathops.
"""

from __future__ import annotations

import json
import os
import sys

import pathops
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

from core import CAP, Glyph, outline, shift_segs, translate
from glyphs import NO_KERN, SMALL, SMALL_CAPS, UNICODES, letters

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'dist')

FAMILY = 'Temir Bengu'
WEIGHTS = {'Light': (300, 46), 'Regular': (400, 64), 'Medium': (500, 84), 'Bold': (700, 110)}
SB = 74  # side bearing of a straight stem at Regular


def scale_segs(segs: list[tuple], k: float) -> list[tuple]:
    return [(s[0], *[v * k for v in s[1:]]) for s in segs]


def draw(fn, w: float, sb: float, k: float = 1.0) -> dict:
    """Run one glyph's strokes at stroke width w, optionally shrunk to a small capital."""
    g = Glyph(w / k)
    fn(g)
    path = outline(g)
    strokes = [
        {'segs': s.segs, 'closed': s.closed, 'w': s.width or g.w, 'ycut': s.ycut, 'xcut': s.xcut}
        for s in g.strokes
    ]
    fills = [list(poly) for poly in g.fills]
    if k != 1.0:
        path = path.transform(k, 0, 0, k, 0, 0)
        for s in strokes:
            s['segs'] = scale_segs(s['segs'], k)
            s['w'] *= k
        fills = [[(x * k, y * k) for x, y in poly] for poly in fills]
    has_ink = bool(list(path.segments))
    x0, _, x1, _ = path.bounds if has_ink else (0, 0, 0, 0)
    if g.width is not None:
        adv = g.width * k
        left = (adv - (x1 - x0)) / 2
    else:
        left = sb * g.lsb
        adv = left + (x1 - x0) + sb * g.rsb
    dx = left - x0
    path = translate(path, dx)
    for s in strokes:
        s['segs'] = shift_segs(s['segs'], dx)
    fills = [[(x + dx, y) for x, y in poly] for poly in fills]
    return {'path': path, 'advance': round(adv), 'strokes': strokes, 'fills': fills}


def build(w: float) -> dict[str, dict]:
    defs = letters()
    sb = SB * (1 - (w - 64) / 520)
    glyphs = {name: draw(fn, w, sb) for name, fn in defs.items()}
    for name, (base, _) in SMALL_CAPS.items():
        glyphs[name] = draw(defs[base], w, sb * 0.94, SMALL)
    # Proportional figures (pnum) for large numbers: the same drawings on their own widths,
    # so a 1 does not stand in a gap. Tabular stays the default, for columns of money.
    for name in FIGURES:

        def proportional(g, fn=defs[name]):
            fn(g)
            g.width = None
            g.sides(0.62, 0.62)

        glyphs[f'{name}.pnum'] = draw(proportional, w, sb)
    return glyphs


FIGURES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']


ROWS = 35


def profile(path, n: int = ROWS):
    """Left and right ink edges of a shape at n heights between baseline and cap line."""
    rows = []
    b = path.bounds
    for i in range(n):
        y = CAP * (i + 0.5) / n
        band = pathops.Path()
        band.moveTo(b[0] - 10, y - 3)
        band.lineTo(b[2] + 10, y - 3)
        band.lineTo(b[2] + 10, y + 3)
        band.lineTo(b[0] - 10, y + 3)
        band.close()
        cut = pathops.op(path, band, pathops.PathOp.INTERSECTION)
        if not list(cut.segments):
            rows.append(None)
        else:
            cb = cut.bounds
            rows.append((cb[0], cb[2]))
    return rows


def open_depth(depth: list[float], limit: float, enclosed: float = 0.25) -> list[float]:
    """
    How much of the white space beside a shape counts as space between letters. White that
    is open to the top or the bottom (beside an A, under the bar of a T) counts in full.
    White that is closed in by the letter's own strokes (between the arms of an E, in the
    mouth of a C) belongs mostly to the letter, so only a quarter of it counts.
    """
    n = len(depth)
    from_top = depth[:]
    for i in range(n - 2, -1, -1):
        from_top[i] = min(depth[i], from_top[i + 1])
    from_bottom = depth[:]
    for i in range(1, n):
        from_bottom[i] = min(depth[i], from_bottom[i - 1])
    out = []
    for i in range(n):
        free = max(from_top[i], from_bottom[i])
        out.append(free + enclosed * min(depth[i] - free, limit))
    return out


def kerning(glyphs: dict[str, dict], report: bool = False) -> dict[tuple[str, str], int]:
    """
    Optical kerning from the shapes themselves. For every pair, measure the white between
    the two outlines row by row, average it so that the nearest stretches weigh most, and
    move the pair until that average is what it is between two straight stems. A pair is
    never pulled so close that any part of it comes nearer than a set distance.
    """
    names = [
        n
        for n in glyphs
        if n not in NO_KERN and not n.startswith('arrow') and list(glyphs[n]['path'].segments)
    ]
    prof = {n: profile(glyphs[n]['path']) for n in names}
    target = glyphs['H']['advance'] - (prof['H'][0][1] - prof['H'][0][0])
    far = 3.0 * target
    right: dict[str, list[float]] = {}
    left: dict[str, list[float]] = {}
    short = set()
    for n in names:
        rows = prof[n]
        adv = glyphs[n]['advance']
        if sum(r is not None for r in rows) <= ROWS * 0.36:
            short.add(n)
        right[n] = open_depth([far if r is None else adv - r[1] for r in rows], target)
        left[n] = open_depth([far if r is None else r[0] for r in rows], target)
    raw_right = {n: [None if r is None else glyphs[n]['advance'] - r[1] for r in prof[n]] for n in names}
    raw_left = {n: [None if r is None else r[0] for r in prof[n]] for n in names}

    out: dict[tuple[str, str], int] = {}
    for a in names:
        for b in names:
            gaps = [min(far, ra + lb) for ra, lb in zip(right[a], left[b])]
            mean = (sum(g**-2 for g in gaps) / len(gaps)) ** -0.5
            k = (target - mean) * 0.9
            hard = [ra + lb for ra, lb in zip(raw_right[a], raw_left[b]) if ra is not None and lb is not None]
            if hard:
                k = max(k, 0.56 * target - min(hard))
            floor = -84 if (a in short or b in short) else -150
            k = round(max(floor, min(40, k)))
            if abs(k) >= 6:
                out[(a, b)] = k
    if report:
        for pair in ('HH', 'OO', 'HO', 'EE', 'LL', 'AV', 'VA', 'LT', 'TA', 'IJ', 'LA', 'EM', 'TE', 'NT', 'ST', 'RS', 'PS', 'KA', 'YO', 'AT', 'DO', 'OD', 'EP', 'ER', 'ND'):
            print(pair, out.get((pair[0], pair[1]), 0), end='  ')
        print()
    return out


def svg_path(path) -> str:  # kept for specimens
    """The outline as an SVG path with y pointing down and the baseline at 0."""
    pen = SVGPathPen(None, ntos=lambda v: str(round(v)))
    path.draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
    return pen.getCommands()


def svg_segs(segs: list[tuple], closed: bool) -> str:
    out = []
    for s in segs:
        vals = [round(v) if i % 2 == 0 else -round(v) for i, v in enumerate(s[1:])]
        out.append(s[0] + ' '.join(str(v) for v in vals))
    return ''.join(out) + ('Z' if closed else '')


def make_font(style: str, weight: int, w: float):
    glyphs = build(w)
    order = ['.notdef', 'space'] + list(glyphs)
    cmap: dict[int, str] = {0x20: 'space', 0xA0: 'space', 0x2009: 'space'}
    for name, codes in UNICODES.items():
        for c in codes:
            cmap[c] = name
    for name, (_, codes) in SMALL_CAPS.items():
        for c in codes:
            cmap[c] = name

    tt, metrics = {}, {}
    pen = TTGlyphPen(None)
    for x0, y0, x1, y1, cw in ((60, 0, 440, CAP, True), (60 + w, w, 440 - w, CAP - w, False)):
        pts = [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]
        if not cw:
            pts.reverse()
        pen.moveTo(pts[0])
        for p in pts[1:]:
            pen.lineTo(p)
        pen.closePath()
    tt['.notdef'] = pen.glyph()
    metrics['.notdef'] = (500, 60)
    tt['space'] = TTGlyphPen(None).glyph()
    metrics['space'] = (round(236 - w * 0.2), 0)
    for name, g in glyphs.items():
        pen = TTGlyphPen(None)
        g['path'].draw(Cu2QuPen(pen, max_err=0.5, reverse_direction=True))
        tt[name] = pen.glyph()
        metrics[name] = (g['advance'], round(g['path'].bounds[0]))

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(tt)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=920, descent=-220)
    fb.setupNameTable(
        {
            'familyName': FAMILY,
            'styleName': style,
            'uniqueFontIdentifier': f'Temir: {FAMILY} {style}: 2026',
            'fullName': f'{FAMILY} {style}',
            'psName': f'TemirBengu-{style}',
            'version': 'Version 1.000',
            'copyright': 'Copyright 2026 Temir. Drawn for temir.ai.',
            'designer': 'Temir',
            'licenseDescription': 'MIT License. See the Temir repository.',
        }
    )
    fb.setupOS2(
        version=4,
        sTypoAscender=920,
        sTypoDescender=-220,
        sTypoLineGap=0,
        usWinAscent=1020,
        usWinDescent=300,
        usWeightClass=weight,
        sCapHeight=CAP,
        sxHeight=round(CAP * SMALL),
        fsSelection=0x40 | 0x80,
        achVendID='TMIR',
    )
    fb.setupPost()

    kern = kerning(glyphs, report=style == 'Medium')
    fea = [
        'languagesystem DFLT dflt;',
        'languagesystem latn dflt;',
        'languagesystem latn TRK;',
        'feature locl { script latn; language TRK; sub I.sc by Idotaccent.sc; } locl;',
        'feature pnum {',
        *[f'  sub {n} by {n}.pnum;' for n in FIGURES],
        '} pnum;',
        'feature kern {',
        *[f'  pos {a} {b} {k};' for (a, b), k in kern.items()],
        '} kern;',
    ]
    addOpenTypeFeaturesFromString(fb.font, '\n'.join(fea))

    # carving strokes for the site, keyed by character
    name_to_chars: dict[str, list[str]] = {}
    for code, name in cmap.items():
        name_to_chars.setdefault(name, []).append(chr(code))
    strokes: dict[str, dict] = {}
    for name, g in glyphs.items():
        entry: dict = {
            'a': g['advance'],
            's': [[svg_segs(s['segs'], s['closed']), round(s['w'])] for s in g['strokes']],
        }
        if g['fills']:
            entry['f'] = [
                'M' + 'L'.join(f'{round(x)} {-round(y)}' for x, y in poly) + 'Z' for poly in g['fills']
            ]
        for ch in name_to_chars.get(name, []):
            strokes[ch] = entry
    data = {'cap': CAP, 'stroke': w, 'space': metrics['space'][0], 'glyphs': strokes}
    return fb.font, data, len(glyphs), len(kern)


WEB = os.path.normpath(os.path.join(HERE, '..', '..', 'apps', 'web', 'src', 'assets', 'bengu'))


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(WEB, exist_ok=True)
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    for style, (weight, w) in WEIGHTS.items():
        if only and style not in only:
            continue
        font, data, n, nk = make_font(style, weight, w)
        font.save(os.path.join(OUT, f'TemirBengu-{style}.ttf'))
        font.flavor = 'woff2'
        font.save(os.path.join(OUT, f'TemirBengu-{style}.woff2'))
        font.save(os.path.join(WEB, f'TemirBengu-{style}.woff2'))
        # The site carves its headlines in Medium; the other weights only need the font.
        targets = [OUT] + ([WEB] if style == 'Medium' else [])
        for folder in targets:
            with open(os.path.join(folder, f'strokes-{style.lower()}.json'), 'w') as f:
                json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        print(f'{style}: {n} glyphs, {nk} kerning pairs')


if __name__ == '__main__':
    main()
