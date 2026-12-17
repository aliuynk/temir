"""
Temir Bengü: the letters.

Rules of the hand, taken from how the Orkhon inscriptions are cut:
  1. One stroke width. No thick and thin.
  2. Every stroke ends square to its own direction, or flat on the baseline and cap line.
  3. Strokes meet in sharp points. Vertices are never rounded or blunted.
  4. Bowls are bows: an arc strung from corner to corner of a stem, so it leaves the stem at
     an angle instead of flowing out of it (B, D, P, R).
  5. Every dot is a lozenge, the mark of a chisel corner.
Proportions follow Roman inscriptions: wide rounds, narrow E F L S, splayed M.
"""

from __future__ import annotations

import math

from core import AV, CAP, OV, Glyph, apex, arc, arc_point, ext, sharp, tangent_from, x_at

MID = 358  # centre line of the bars of E, F, H
LEAN = 0.36  # how sharply a bow leaves its stem (0 = flows out of it like a normal bowl)


def bow(
    g: Glyph,
    x0: float,
    y_top: float,
    y_bot: float,
    x_right: float,
    trim: str = 'tb',
    lean: float | None = None,
    k1: float = 0.5,
    k2: float = 0.6,
):
    """
    A bow strung on the stem between (x0, y_top) and (x0, y_bot), reaching x_right. The outer
    edge of the stroke passes through both corners and leaves them at an angle instead of
    flowing out of the stem. Where `trim` names an end (t, b), the stem is cut along the same
    line, so the bow springs from the stem's outer corner like a blade. `lean` is how much of
    the bow's half height its first tangent has used up by the time it reaches the nose.
    """
    h = g.h
    lean = LEAN if lean is None else lean
    v = (y_top - y_bot) / 2
    ta = lean * v / (x_right - x0)
    a = math.atan(ta)
    ca, sa = math.cos(a), math.sin(a)
    ym = (y_top + y_bot) / 2
    top = (x0 - h * sa, y_top - h * ca)
    bot = (x0 - h * sa, y_bot + h * ca)
    mid = (x_right - h, ym)
    e = 1.4 * g.w
    dx, dy = mid[0] - top[0], top[1] - mid[1]
    segs = [
        ('M', top[0] - e * ca, top[1] + e * sa),
        ('L', *top),
        ('C', top[0] + k1 * dx, top[1] - k1 * dx * ta, mid[0], mid[1] + k2 * dy, *mid),
        ('C', mid[0], mid[1] - k2 * dy, bot[0] + k1 * dx, bot[1] + k1 * dx * ta, *bot),
        ('L', bot[0] - e * ca, bot[1] - e * sa),
    ]
    g.path(segs, xcut=(x0, None))
    if 't' in trim:
        g.cut_beyond((x0, y_top), (ca, -sa))
    if 'b' in trim:
        g.cut_beyond((x0, y_bot), (-ca, -sa))


def letters() -> dict[str, callable]:
    G: dict[str, callable] = {}

    def glyph(name):
        def deco(fn):
            G[name] = fn
            return fn

        return deco

    # ---------------------------------------------------------------- straight

    @glyph('I')
    def _(g):
        g.line((g.h, 0), (g.h, CAP))

    @glyph('T')
    def _(g):
        W = 570
        g.line((0, CAP - g.h), (W, CAP - g.h))
        g.line((W / 2, 0), (W / 2, CAP - g.h))
        g.sides(0.45, 0.45)

    @glyph('E')
    def _(g):
        W, h = 420, g.h
        g.poly([(W, CAP - h), (h, CAP - h), (h, h), (W, h)])
        g.line((h, MID), (W - 50, MID))
        g.sides(1, 0.55)

    @glyph('F')
    def _(g):
        W, h = 405, g.h
        g.poly([(W, CAP - h), (h, CAP - h), (h, 0)])
        g.line((h, MID - 14), (W - 45, MID - 14))
        g.sides(1, 0.4)

    @glyph('L')
    def _(g):
        W, h = 400, g.h
        g.poly([(h, CAP), (h, h), (W, h)])
        g.sides(1, 0.4)

    @glyph('H')
    def _(g):
        W, h = 590, g.h
        g.line((h, 0), (h, CAP))
        g.line((W - h, 0), (W - h, CAP))
        g.line((h, MID), (W - h, MID))

    # ---------------------------------------------------------------- pointed

    @glyph('A')
    def _(g):
        W, h = 640, g.h
        tip = (W / 2, CAP + AV)
        fl, fr = (h * 1.2, 0), (W - h * 1.2, 0)
        c = apex(tip, fl, fr, h)
        g.poly([ext(c, fl, 90), c, ext(c, fr, 90)], ycut=(0, None))
        yb = 196
        g.line((x_at(c, fl, yb), yb), (x_at(c, fr, yb), yb))
        g.sides(0.3, 0.3)

    @glyph('V')
    def _(g):
        W, h = 620, g.h
        tip = (W / 2, -AV)
        tl, tr = (h * 1.2, CAP), (W - h * 1.2, CAP)
        c = apex(tip, tl, tr, h)
        g.poly([ext(c, tl, 90), c, ext(c, tr, 90)], ycut=(None, CAP))
        g.sides(0.3, 0.3)

    @glyph('M')
    def _(g):
        W, h = 790, g.h
        f0, f3 = (h * 1.05, 0), (W - h * 1.05, 0)
        pts = sharp(
            [
                ('c', f0),
                ('t', (104, CAP + AV)),
                ('t', (W / 2, -AV)),
                ('t', (W - 104, CAP + AV)),
                ('c', f3),
            ],
            h,
        )
        pts[0] = ext(pts[1], f0, 90)
        pts[4] = ext(pts[3], f3, 90)
        g.poly(pts, ycut=(0, None))
        g.sides(0.75, 0.75)

    @glyph('N')
    def _(g):
        W, h = 610, g.h
        pts = sharp(
            [('c', (h, 0)), ('t', (0, CAP + AV)), ('t', (W, -AV)), ('c', (W - h, CAP))], h
        )
        g.poly(pts)

    @glyph('W')
    def _(g):
        W, h = 960, g.h
        a, e = (h * 1.2, CAP), (W - h * 1.2, CAP)
        pts = sharp(
            [
                ('c', a),
                ('t', (W * 0.27, -AV)),
                ('t', (W / 2, CAP + AV)),
                ('t', (W * 0.73, -AV)),
                ('c', e),
            ],
            h,
        )
        pts[0] = ext(pts[1], a, 90)
        pts[4] = ext(pts[3], e, 90)
        g.poly(pts, ycut=(None, CAP))
        g.sides(0.3, 0.3)

    @glyph('K')
    def _(g):
        W, h = 560, g.h
        g.line((h, 0), (h, CAP))
        j = (h * 2.35, 372)
        tr, br = (W - h * 1.3, CAP), (W - h * 1.1, 0)
        g.poly([ext(j, tr, 90), j, ext(j, br, 90)], ycut=(0, CAP))
        g.sides(1, 0.3)

    @glyph('X')
    def _(g):
        W, h = 600, g.h
        a, b = (h * 1.25, 0), (W - h * 1.25 - 12, CAP)
        c, d = (h * 1.25 + 12, CAP), (W - h * 1.25, 0)
        g.line(ext(b, a, 90), ext(a, b, 90), ycut=(0, CAP))
        g.line(ext(d, c, 90), ext(c, d, 90), ycut=(0, CAP))
        g.sides(0.3, 0.3)

    @glyph('Y')
    def _(g):
        W, h = 600, g.h
        j = (W / 2, 318)
        tl, tr = (h * 1.2, CAP), (W - h * 1.2, CAP)
        g.poly([ext(j, tl, 90), j, ext(j, tr, 90)], ycut=(None, CAP))
        g.line((W / 2, 0), (W / 2, j[1] - h))
        g.sides(0.3, 0.3)

    @glyph('Z')
    def _(g):
        W, h = 560, g.h
        pts = sharp(
            [('c', (24, CAP - h)), ('t', (W, CAP)), ('t', (0, 0)), ('c', (W, h))], h
        )
        g.poly(pts)
        g.sides(0.5, 0.5)

    # ------------------------------------------------------------------ round

    def ring(g, W, cx=None):
        rx, ry = (W - g.w) / 2, (CAP + 2 * OV - g.w) / 2
        return (W / 2 if cx is None else cx), CAP / 2, rx, ry

    @glyph('O')
    def _(g):
        cx, cy, rx, ry = ring(g, 750)
        g.path(arc(cx, cy, rx, ry, 90, 450), closed=True)
        g.sides(0.6, 0.6)

    @glyph('Q')
    def _(g):
        cx, cy, rx, ry = ring(g, 750)
        g.path(arc(cx, cy, rx, ry, 90, 450), closed=True)
        g.line((cx + 70, 205), (cx + 300, -48))
        g.sides(0.6, 0.5)

    @glyph('C')
    def _(g):
        cx, cy, rx, ry = ring(g, 720)
        g.path(arc(cx, cy, rx, ry, 43, 317))
        g.sides(0.6, 0.35)

    @glyph('G')
    def _(g):
        cx, cy, rx, ry = ring(g, 720)
        segs = arc(cx, cy, rx, ry, 43, 360)
        segs.append(('L', cx + 78, cy))
        g.path(segs)
        g.sides(0.6, 0.7)

    @glyph('D')
    def _(g):
        g.line((g.h, 0), (g.h, CAP))
        bow(g, 0, CAP, 0, 640)
        g.xclip = (0, None)
        g.sides(1, 0.55)

    @glyph('P')
    def _(g):
        g.line((g.h, 0), (g.h, CAP))
        bow(g, 0, CAP, 296, 492, trim='t')
        g.xclip = (0, None)
        g.sides(1, 0.45)

    @glyph('R')
    def _(g):
        h = g.h
        g.line((h, 0), (h, CAP))
        bow(g, 0, CAP, 306, 488, trim='t')
        g.xclip = (0, None)
        start, end = (h * 1.6, 336), (512, 0)
        g.line(ext(end, start, 30), ext(start, end, 90), ycut=(0, None))
        g.sides(1, 0.3)

    @glyph('B')
    def _(g):
        g.line((g.h, 0), (g.h, CAP))
        bow(g, 0, CAP, 346, 452, trim='t')
        bow(g, 0, 398, 0, 506, trim='b')
        g.xclip = (0, None)
        g.sides(1, 0.5)

    @glyph('U')
    def _(g):
        W, h = 590, g.h
        r = (W - g.w) / 2
        cy = r + h - OV
        segs = [('M', h, CAP), ('L', h, cy)] + arc(W / 2, cy, r, r, 180, 360, move=False)
        segs.append(('L', W - h, CAP))
        g.path(segs)

    @glyph('J')
    def _(g):
        W, h = 370, g.h
        r = 168
        cy = r + h - OV
        cx = W - h - r
        segs = [('M', W - h, CAP), ('L', W - h, cy)] + arc(cx, cy, r, r, 0, -128, move=False)
        g.path(segs)
        g.sides(0.3, 1)

    @glyph('S')
    def _(g):
        h = g.h
        total = CAP + 2 * OV - g.w  # sum of the two centre-line diameters
        ru, rl = total * 0.235, total * 0.265
        rxu, rxl = ru * 1.26, rl * 1.24
        cx = rxl + h
        yl = rl + h - OV
        yu = yl + rl + ru
        segs = arc(cx - 6, yu, rxu, ru, 38, 270)
        segs += arc(cx, yl, rxl, rl, 90, -136, move=False)
        g.path(segs)
        g.sides(0.5, 0.5)

    # ---------------------------------------------------------------- figures

    FW = 560  # every figure sits on the same advance, so columns of money line up

    def figure(name):
        def deco(fn):
            def wrapped(g):
                fn(g)
                g.width = FW

            G[name] = wrapped
            return fn

        return deco

    @figure('zero')
    def _(g):
        cx, cy, rx, ry = ring(g, 520)
        g.path(arc(cx, cy, rx, ry, 90, 450), closed=True)

    @figure('one')
    def _(g):
        h = g.h
        xs = 250
        pts = sharp([('c', (xs - 205, CAP - 168)), ('t', (xs + h, CAP + 4)), ('c', (xs, 0))], h)
        g.poly(pts)

    @figure('two')
    def _(g):
        W, h = 480, g.h
        r = (W - g.w) / 2 - 6
        cx, cy = W / 2, CAP + OV - h - r
        corner = (h * 1.2, h)
        for _ in range(30):
            touch, ang = tangent_from(corner, cx, cy, r, 1)
            corner = apex((0, 0), touch, (W, h), h)
        segs = arc(cx, cy, r, r, 158, ang) + [('L', *corner), ('L', W, h)]
        g.path(segs)

    @figure('three')
    def _(g):
        W, h = 470, g.h
        r = 208
        cx, cy = W - h - r, r + h - OV
        start = arc_point(cx, cy, r, r, 124)
        top = sharp([('c', (26, CAP - h)), ('t', (W - 18, CAP)), ('c', start)], h)
        g.poly([top[0], top[1], start])
        back = ext(start, top[1], -60)
        g.path([('M', *back), ('L', *start)] + arc(cx, cy, r, r, 124, -142, move=False), join='bevel')

    @figure('four')
    def _(g):
        W, h = 520, g.h
        xs, yb = 372, 196
        pts = sharp(
            [('c', (xs, -80)), ('t', (xs + h, CAP + 2)), ('t', (0, yb - h)), ('c', (W, yb))], h
        )
        g.poly(pts, ycut=(0, None))

    @figure('five')
    def _(g):
        W, h = 470, g.h
        r = 216
        cx, cy = W - h - r, r + h - OV
        start = arc_point(cx, cy, r, r, 138)
        corner = (start[0] + 20, CAP - h)
        g.poly([(W - 28, CAP - h), corner, start])
        back = ext(start, corner, -60)
        g.path([('M', *back), ('L', *start)] + arc(cx, cy, r, r, 138, -146, move=False), join='bevel')

    def six(g, flip=False):
        W, h = 500, g.h
        r = (W - g.w) / 2
        cx, cy = W / 2, r + h - OV
        top = (cx + 92, CAP + 60)
        touch, ang = tangent_from(top, cx, cy, r, 1)
        segs = [('M', *top), ('L', *touch)] + arc(cx, cy, r, r, ang, ang + 360, move=False)
        if flip:
            segs = [
                (s[0], *[(W - v) if i % 2 == 0 else (CAP - v) for i, v in enumerate(s[1:])])
                for s in segs
            ]
        g.path(segs, ycut=(-OV, CAP + OV) if not flip else (-OV, CAP + OV))
        g.yclip = (None, CAP) if not flip else (0, None)

    @figure('six')
    def _(g):
        six(g)

    @figure('nine')
    def _(g):
        six(g, flip=True)

    @figure('seven')
    def _(g):
        W, h = 470, g.h
        foot = (150, 0)
        pts = sharp([('c', (0, CAP - h)), ('t', (W, CAP)), ('c', foot)], h)
        pts[2] = ext(pts[1], foot, 90)
        g.poly(pts, ycut=(0, None))

    @figure('eight')
    def _(g):
        W, h = 500, g.h
        total = CAP + 2 * OV - g.w
        ru, rl = total * 0.232, total * 0.268
        cx = W / 2
        yl = rl + h - OV
        yu = yl + rl + ru
        g.path(arc(cx, yl, (W - g.w) / 2, rl, 90, 450), closed=True)
        g.path(arc(cx, yu, (W - g.w) / 2 - 26, ru, -90, 270), closed=True)

    # ------------------------------------------------------------ punctuation

    def R(g):
        return 0.8 * g.w  # half diagonal of the lozenge dot

    @glyph('period')
    def _(g):
        r = R(g)
        g.lozenge(r, r - 6, r)
        g.sides(0.5, 0.5)

    def comma_at(g, cx, cy):
        r = R(g)
        g.fill([(cx, cy + r), (cx + r, cy), (cx - 0.2 * r, cy - 2.3 * r), (cx - r, cy)])

    @glyph('comma')
    def _(g):
        r = R(g)
        comma_at(g, r, r - 6)
        g.sides(0.5, 0.5)

    @glyph('colon')
    def _(g):
        r = R(g)
        g.lozenge(r, 196, r)
        g.lozenge(r, 504, r)
        g.sides(0.7, 0.7)

    @glyph('semicolon')
    def _(g):
        r = R(g)
        comma_at(g, r, 196)
        g.lozenge(r, 504, r)
        g.sides(0.7, 0.7)

    @glyph('twodots')  # the word divider of the Orkhon inscriptions
    def _(g):
        r = R(g) * 1.05
        g.lozenge(r, 150, r)
        g.lozenge(r, 550, r)
        g.sides(1.5, 1.5)

    @glyph('periodcentered')
    def _(g):
        r = R(g)
        g.lozenge(r, 350, r)
        g.sides(1.2, 1.2)

    @glyph('bullet')
    def _(g):
        r = R(g) * 1.5
        g.lozenge(r, 350, r)
        g.sides(1, 1)

    @glyph('exclam')
    def _(g):
        r = R(g)
        g.line((r, 222), (r, CAP))
        g.lozenge(r, r - 6, r)
        g.sides(0.7, 0.7)

    @glyph('question')
    def _(g):
        h = g.h
        r = 172
        cx, cy = r + h, CAP + OV - h - r
        end = arc_point(cx, cy, r, r, -38)
        turn = (cx + 6, 330)
        segs = arc(cx, cy, r, r, 164, -38) + [('L', *turn), ('L', turn[0], 222)]
        g.path(segs)
        g.lozenge(turn[0], R(g) - 6, R(g))
        g.sides(0.5, 0.5)

    @glyph('hyphen')
    def _(g):
        g.line((0, 330), (250, 330))
        g.sides(0.7, 0.7)

    @glyph('endash')
    def _(g):
        g.line((0, 330), (450, 330))
        g.sides(0.7, 0.7)

    @glyph('emdash')
    def _(g):
        g.line((0, 330), (780, 330))
        g.sides(0.5, 0.5)

    @glyph('underscore')
    def _(g):
        g.line((0, -90), (520, -90))
        g.sides(0, 0)

    @glyph('slash')
    def _(g):
        g.line((0, -80), (330, CAP + 80))
        g.sides(0.3, 0.3)

    @glyph('backslash')
    def _(g):
        g.line((330, -80), (0, CAP + 80))
        g.sides(0.3, 0.3)

    @glyph('bar')
    def _(g):
        g.line((g.h, -120), (g.h, CAP + 120))

    @glyph('parenleft')
    def _(g):
        r = 660
        g.path(arc(r + g.h, 350, r, r, 140, 220))
        g.sides(0.6, 0.3)

    @glyph('parenright')
    def _(g):
        r = 660
        g.path(arc(-r, 350, r, r, 40, -40))
        g.sides(0.3, 0.6)

    @glyph('bracketleft')
    def _(g):
        h = g.h
        g.poly([(200, CAP + 80 - h), (h, CAP + 80 - h), (h, -80 + h), (200, -80 + h)])
        g.sides(1, 0.3)

    @glyph('bracketright')
    def _(g):
        h = g.h
        g.poly([(0, CAP + 80 - h), (200 - h, CAP + 80 - h), (200 - h, -80 + h), (0, -80 + h)])
        g.sides(0.3, 1)

    def tick(g, x, lean):
        top = (x + lean, CAP)
        bot = (x, CAP - 215)
        g.line(ext(bot, top, 60), bot, ycut=(None, CAP))

    @glyph('quotesingle')
    def _(g):
        tick(g, g.h, 0)
        g.sides(0.6, 0.6)

    @glyph('quotedbl')
    def _(g):
        tick(g, g.h, 0)
        tick(g, g.h + 2.3 * g.w, 0)
        g.sides(0.6, 0.6)

    @glyph('quoteright')
    def _(g):
        tick(g, g.h, 70)
        g.sides(0.5, 0.5)

    @glyph('quoteleft')
    def _(g):
        tick(g, g.h + 70, -70)
        g.sides(0.5, 0.5)

    @glyph('quotedblright')
    def _(g):
        tick(g, g.h, 70)
        tick(g, g.h + 2.2 * g.w, 70)
        g.sides(0.5, 0.5)

    @glyph('quotedblleft')
    def _(g):
        tick(g, g.h + 70, -70)
        tick(g, g.h + 70 + 2.2 * g.w, -70)
        g.sides(0.5, 0.5)

    # ---------------------------------------------------------------- symbols

    @glyph('plus')
    def _(g):
        g.line((0, 340), (400, 340))
        g.line((200, 140), (200, 540))
        g.sides(0.7, 0.7)

    @glyph('minus')
    def _(g):
        g.line((0, 340), (400, 340))
        g.sides(0.7, 0.7)

    @glyph('equal')
    def _(g):
        g.line((0, 250), (400, 250))
        g.line((0, 430), (400, 430))
        g.sides(0.7, 0.7)

    @glyph('multiply')
    def _(g):
        g.line((0, 170), (340, 510))
        g.line((0, 510), (340, 170))
        g.sides(0.7, 0.7)

    @glyph('less')
    def _(g):
        pts = sharp([('c', (400, 560)), ('t', (0, 340)), ('c', (400, 120))], g.h)
        g.poly(pts)
        g.sides(0.6, 0.6)

    @glyph('greater')
    def _(g):
        pts = sharp([('c', (0, 560)), ('t', (400, 340)), ('c', (0, 120))], g.h)
        g.poly(pts)
        g.sides(0.6, 0.6)

    @glyph('asterisk')
    def _(g):
        cx, cy, r = 160, 545, 160
        for a in (90, 30, 150):
            dx, dy = r * math.cos(math.radians(a)), r * math.sin(math.radians(a))
            g.line((cx - dx, cy - dy), (cx + dx, cy + dy))
        g.sides(0.5, 0.5)

    @glyph('numbersign')
    def _(g):
        g.line((150, 20), (210, 680))
        g.line((370, 20), (430, 680))
        g.line((20, 240), (540, 240))
        g.line((40, 460), (560, 460))
        g.sides(0.5, 0.5)

    @glyph('percent')
    def _(g):
        h = g.h
        r = 104
        g.path(arc(r + h, CAP + OV - h - r, r, r, 90, 450), closed=True)
        g.path(arc(690 - r - h, r + h - OV, r, r, 90, 450), closed=True)
        g.line((150, -20), (540, CAP + 20))
        g.sides(0.5, 0.5)

    @glyph('ampersand')
    def _(g):
        h = g.h
        total = CAP + 2 * OV - g.w
        ru, rl = total * 0.235, total * 0.265
        rxu, rxl = ru * 1.2, rl * 1.24
        cx = rxl + h
        yl = rl + h - OV
        yu = yl + rl + ru
        g.path(arc(cx - 8, yu, rxu, ru, 30, 270))
        g.path(arc(cx, yl, rxl, rl, 90, 334))
        g.line((cx - 40, yl + rl), (cx + rxl + 70, yl + rl))
        g.sides(0.5, 0.4)

    @glyph('dollar')
    def _(g):
        G['S'](g)
        b_cx = None
        xs = [seg[-2] for st in g.strokes for seg in st.segs]
        cx = (min(xs) + max(xs)) / 2
        g.line((cx, CAP - g.h), (cx, CAP + 84))
        g.line((cx, -84), (cx, g.h))
        g.width = FW

    @glyph('Euro')
    def _(g):
        cx, cy, rx, ry = ring(g, 640)
        g.path(arc(cx, cy, rx, ry, 48, 312))
        g.line((-30, 420), (400, 420))
        g.line((-30, 290), (370, 290))
        g.width = FW

    @glyph('lira')
    def _(g):
        h = g.h
        xs = 150
        g.path([('M', xs, CAP), ('L', xs, h), ('C', xs + 190, h, xs + 330, 150, xs + 330, 340)])
        g.line((0, 356), (350, 522))
        g.line((0, 226), (350, 392))
        g.width = FW

    def arrow(g, angle):
        W, y, h = 640, 340, g.h
        head = sharp([('c', (W - 215, y + 215)), ('t', (W, y)), ('c', (W - 215, y - 215))], h)
        shaft = [(0, y), (W - h * 1.42, y)]
        a = math.radians(angle)
        ca, sa = math.cos(a), math.sin(a)
        cx, cy = W / 2, y

        def rot(p):
            x, yy = p[0] - cx, p[1] - cy
            return (cx + x * ca - yy * sa, cy + x * sa + yy * ca)

        g.poly([rot(p) for p in head])
        g.line(rot(shaft[0]), rot(shaft[1]))
        g.sides(0.8, 0.8)

    @glyph('arrowright')
    def _(g):
        arrow(g, 0)

    @glyph('arrowleft')
    def _(g):
        arrow(g, 180)

    @glyph('arrowup')
    def _(g):
        arrow(g, 90)

    @glyph('arrowdown')
    def _(g):
        arrow(g, -90)

    @glyph('arrowupright')
    def _(g):
        h = g.h
        pts = sharp([('c', (150, 600 - h)), ('t', (560, 600)), ('c', (560 - h, 190))], h)
        g.poly(pts)
        g.line((40, 80), (560 - h * 1.7, 600 - h * 1.7))
        g.sides(0.8, 0.8)

    # -------------------------------------------------------------- Turkish

    def above(g, base, dots):
        G[base](g)
        xs = [seg[-2] for st in g.strokes for seg in st.segs]
        cx = (min(xs) + max(xs)) / 2
        r = R(g) * 0.86
        y = CAP + 56 + r
        if dots == 1:
            g.lozenge(cx, y, r)
        else:
            g.lozenge(cx - 1.55 * r, y, r)
            g.lozenge(cx + 1.55 * r, y, r)

    def cedilla(g, base):
        G[base](g)
        xs = [seg[-2] for st in g.strokes for seg in st.segs]
        cx = (min(xs) + max(xs)) / 2 + 8
        r = R(g) * 0.8
        g.fill([(cx - r * 0.2, -OV + 4), (cx + r * 1.1, -OV + 4), (cx - r * 0.7, -OV - 2.6 * r), (cx - r * 1.6, -OV - 1.5 * r)])

    @glyph('Idotaccent')
    def _(g):
        above(g, 'I', 1)

    @glyph('Odieresis')
    def _(g):
        above(g, 'O', 2)

    @glyph('Udieresis')
    def _(g):
        above(g, 'U', 2)

    @glyph('Ccedilla')
    def _(g):
        cedilla(g, 'C')

    @glyph('Scedilla')
    def _(g):
        cedilla(g, 'S')

    @glyph('Gbreve')
    def _(g):
        G['G'](g)
        xs = [seg[-2] for st in g.strokes for seg in st.segs]
        cx = (min(xs) + max(xs)) / 2 - 6
        g.path(arc(cx, CAP + 300, 150, 190, -124, -56), width=g.w * 0.84)

    # --------------------------------------------- Orkhon: temir qapïɣ, as cut

    @glyph('u10C45')  # t (with front vowels): the T of temir
    def _(g):
        h = g.h
        g.line((h, 0), (h, CAP))
        peak = (352, 462)
        g.path([('M', h, 262), ('L', *peak), ('C', 304, 330, 318, 150, 392, -60)], ycut=(0, None))
        g.sides(1, 0.4)

    @glyph('u10C34')  # q
    def _(g):
        h = g.h
        W = 392 + h
        g.line((W - h, 0), (W - h, CAP))
        peak = (W - 352, 462)
        g.path([('M', W - h, 262), ('L', *peak), ('C', W - 304, 330, W - 318, 150, W - 392, -60)], ycut=(0, None))
        g.sides(0.4, 1)

    @glyph('u10C22')  # m
    def _(g):
        h = g.h
        W = 720
        top, bot = (286, CAP + 6), (286, -6)
        pts = sharp([('c', top), ('t', (W, 350)), ('c', bot)], h)
        g.poly(pts)
        g.line((-60, 596), (470, 150), xcut=(0, None))
        g.line((-60, 104), (470, 550), xcut=(0, None))
        g.sides(0.6, 0.3)

    @glyph('u10C3C')  # r (with front vowels)
    def _(g):
        h = g.h
        W, cx = 600, 300
        pts = sharp(
            [
                ('c', (34, 548)),
                ('t', (160, CAP + AV)),
                ('c', (cx, 512)),
                ('t', (W - 160, CAP + AV)),
                ('c', (W - 34, 548)),
            ],
            h,
        )
        g.poly(pts)
        g.line((cx, 0), (cx, 512))
        g.sides(0.4, 0.4)

    @glyph('u10C03')  # i
    def _(g):
        h = g.h
        pts = sharp([('c', (h, 0)), ('t', (0, CAP + 4)), ('c', (318, 548))], h)
        g.poly(pts)
        g.sides(1, 0.4)

    @glyph('u10C2F')  # p
    def _(g):
        h = g.h
        W = 330
        pts = sharp([('c', (12, 548)), ('t', (W, CAP + 4)), ('c', (W - h, 0))], h)
        g.poly(pts)
        g.sides(0.4, 1)

    @glyph('u10C0D')  # gh
    def _(g):
        W = 560
        g.path(arc(-128, 500, 330, 250, 52, -52))
        g.path(arc(W + 128, 500, 330, 250, 128, 232))
        g.line((W / 2, 0), (W / 2, 262))
        g.sides(0.5, 0.5)

    return G


SMALL = 0.8  # small capitals: the same strokes at four fifths of the height

UNICODES: dict[str, list[int]] = {
    'zero': [0x30], 'one': [0x31], 'two': [0x32], 'three': [0x33], 'four': [0x34],
    'five': [0x35], 'six': [0x36], 'seven': [0x37], 'eight': [0x38], 'nine': [0x39],
    'period': [0x2E], 'comma': [0x2C], 'colon': [0x3A], 'semicolon': [0x3B],
    'twodots': [0x205A], 'periodcentered': [0xB7], 'bullet': [0x2022],
    'exclam': [0x21], 'question': [0x3F], 'hyphen': [0x2D, 0x2010, 0x2011],
    'endash': [0x2013], 'emdash': [0x2014], 'underscore': [0x5F], 'slash': [0x2F],
    'backslash': [0x5C], 'bar': [0x7C], 'parenleft': [0x28], 'parenright': [0x29],
    'bracketleft': [0x5B], 'bracketright': [0x5D], 'quotesingle': [0x27],
    'quotedbl': [0x22], 'quoteright': [0x2019], 'quoteleft': [0x2018],
    'quotedblright': [0x201D], 'quotedblleft': [0x201C], 'plus': [0x2B],
    'minus': [0x2212], 'equal': [0x3D], 'multiply': [0xD7], 'less': [0x3C],
    'greater': [0x3E], 'asterisk': [0x2A], 'numbersign': [0x23], 'percent': [0x25],
    'ampersand': [0x26], 'dollar': [0x24], 'Euro': [0x20AC], 'lira': [0x20BA],
    'arrowright': [0x2192], 'arrowleft': [0x2190], 'arrowup': [0x2191],
    'arrowdown': [0x2193], 'arrowupright': [0x2197],
    'Idotaccent': [0x130], 'Odieresis': [0xD6], 'Udieresis': [0xDC],
    'Ccedilla': [0xC7], 'Scedilla': [0x15E], 'Gbreve': [0x11E],
    'u10C45': [0x10C45], 'u10C34': [0x10C34], 'u10C22': [0x10C22], 'u10C3C': [0x10C3C],
    'u10C03': [0x10C03], 'u10C2F': [0x10C2F], 'u10C0D': [0x10C0D],
}
for _ch in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
    UNICODES[_ch] = [ord(_ch)]

# lowercase code points get small capitals
SMALL_CAPS: dict[str, tuple[str, list[int]]] = {
    f'{c}.sc': (c, [ord(c.lower())]) for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
}
SMALL_CAPS['I.sc'] = ('I', [ord('i'), 0x131])
SMALL_CAPS['Idotaccent.sc'] = ('Idotaccent', [])
SMALL_CAPS['Odieresis.sc'] = ('Odieresis', [0xF6])
SMALL_CAPS['Udieresis.sc'] = ('Udieresis', [0xFC])
SMALL_CAPS['Ccedilla.sc'] = ('Ccedilla', [0xE7])
SMALL_CAPS['Scedilla.sc'] = ('Scedilla', [0x15F])
SMALL_CAPS['Gbreve.sc'] = ('Gbreve', [0x11F])

NO_KERN = {'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'dollar', 'Euro', 'lira'}
