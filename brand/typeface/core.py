"""
Temir Bengü: stroke engine.

Every glyph is written the way the Orkhon inscriptions were cut: as a handful of strokes
(straight lines and arcs), each with one constant width and square ends. This module turns
those strokes into outlines. Nothing here knows about any particular letter.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from pathops import LineCap, LineJoin, Path, PathOp, op

CAP = 700  # cap height
OV = 10  # how far round shapes pass the baseline and the cap line
AV = 12  # how far a pointed vertex passes them

Point = tuple[float, float]
BIG = 4000.0


def unit(v: Point) -> Point:
    length = math.hypot(v[0], v[1]) or 1.0
    return (v[0] / length, v[1] / length)


def ext(a: Point, b: Point, d: float) -> Point:
    """The point `d` units past `b` on the line from `a` to `b`."""
    u = unit((b[0] - a[0], b[1] - a[1]))
    return (b[0] + u[0] * d, b[1] + u[1] * d)


def x_at(a: Point, b: Point, y: float) -> float:
    """x of the line a-b at height y."""
    t = (y - a[1]) / (b[1] - a[1])
    return a[0] + (b[0] - a[0]) * t


def y_at(a: Point, b: Point, x: float) -> float:
    t = (x - a[0]) / (b[0] - a[0])
    return a[1] + (b[1] - a[1]) * t


def apex(tip: Point, pa: Point, pb: Point, h: float) -> Point:
    """
    Where the centre lines of two strokes must meet so that the sharp outer point of their
    mitred join lands exactly on `tip`. `pa` and `pb` are the far ends of the two strokes.
    """
    c = tip
    for _ in range(40):
        d1 = unit((pa[0] - c[0], pa[1] - c[1]))
        d2 = unit((pb[0] - c[0], pb[1] - c[1]))
        bis = unit((d1[0] + d2[0], d1[1] + d2[1]))
        cos_a = max(-1.0, min(1.0, d1[0] * d2[0] + d1[1] * d2[1]))
        half = math.acos(cos_a) / 2
        reach = h / math.sin(half)
        c = (tip[0] + bis[0] * reach, tip[1] + bis[1] * reach)
    return c


def sharp(points: list[tuple[str, Point]], h: float) -> list[Point]:
    """
    Solve a polyline whose corners are given either as centre-line points ('c') or as the
    outer tips their mitres must reach ('t'). Returns centre-line points.
    """
    pts = [p for _, p in points]
    for _ in range(40):
        for i, (kind, p) in enumerate(points):
            if kind == 't':
                pts[i] = apex(p, pts[i - 1], pts[i + 1], h)
    return pts


def arc(
    cx: float, cy: float, rx: float, ry: float, a0: float, a1: float, move: bool = True
) -> list[tuple]:
    """An elliptical arc from angle a0 to a1 (degrees, counter-clockwise positive) as cubics."""
    segs: list[tuple] = []
    n = max(1, math.ceil(abs(a1 - a0) / 45))
    step = math.radians(a1 - a0) / n
    k = 4 / 3 * math.tan(step / 4)
    t = math.radians(a0)
    x0, y0 = cx + rx * math.cos(t), cy + ry * math.sin(t)
    if move:
        segs.append(('M', x0, y0))
    for _ in range(n):
        t1 = t + step
        x1, y1 = cx + rx * math.cos(t1), cy + ry * math.sin(t1)
        segs.append(
            (
                'C',
                x0 - k * rx * math.sin(t),
                y0 + k * ry * math.cos(t),
                x1 + k * rx * math.sin(t1),
                y1 - k * ry * math.cos(t1),
                x1,
                y1,
            )
        )
        t, x0, y0 = t1, x1, y1
    return segs


def arc_point(cx: float, cy: float, rx: float, ry: float, a: float) -> Point:
    t = math.radians(a)
    return (cx + rx * math.cos(t), cy + ry * math.sin(t))


def tangent_from(p: Point, cx: float, cy: float, r: float, side: int) -> tuple[Point, float]:
    """The point (and its angle) where a line from `p` touches a circle. side=+1 or -1."""
    dx, dy = p[0] - cx, p[1] - cy
    d = math.hypot(dx, dy)
    base = math.atan2(dy, dx)
    off = math.acos(min(1.0, r / d))
    a = base + side * off
    return (cx + r * math.cos(a), cy + r * math.sin(a)), math.degrees(a)


@dataclass
class Stroke:
    segs: list[tuple]
    closed: bool = False
    width: float | None = None
    ycut: tuple[float | None, float | None] = (None, None)
    xcut: tuple[float | None, float | None] = (None, None)
    join: str = 'miter'
    order: int = 0  # carving order, for the drawn-on animation


@dataclass
class Glyph:
    w: float
    strokes: list[Stroke] = field(default_factory=list)
    fills: list[list[Point]] = field(default_factory=list)
    cuts: list[list[Point]] = field(default_factory=list)
    xclip: tuple[float | None, float | None] = (None, None)
    yclip: tuple[float | None, float | None] = (None, None)
    lsb: float = 1.0  # side bearing factors, set by the glyph
    rsb: float = 1.0
    width: float | None = None  # fixed advance (tabular figures)

    @property
    def h(self) -> float:
        return self.w / 2

    def line(self, a: Point, b: Point, **kw) -> None:
        self.strokes.append(Stroke([('M', *a), ('L', *b)], **kw))

    def poly(self, pts: list[Point], closed: bool = False, **kw) -> None:
        segs: list[tuple] = [('M', *pts[0])] + [('L', *p) for p in pts[1:]]
        self.strokes.append(Stroke(segs, closed=closed, **kw))

    def path(self, segs: list[tuple], closed: bool = False, **kw) -> None:
        self.strokes.append(Stroke(segs, closed=closed, **kw))

    def lozenge(self, cx: float, cy: float, r: float, ry: float | None = None) -> None:
        ry = r if ry is None else ry
        self.fills.append([(cx, cy + ry), (cx + r, cy), (cx, cy - ry), (cx - r, cy)])

    def fill(self, pts: list[Point]) -> None:
        self.fills.append(pts)

    def cut(self, pts: list[Point]) -> None:
        """Chisel this polygon away from the finished shape."""
        self.cuts.append(pts)

    def cut_beyond(self, p: Point, d: Point) -> None:
        """Chisel away everything to the left of the line through `p` heading `d`."""
        d = unit(d)
        n = (-d[1], d[0])
        a = (p[0] - d[0] * BIG, p[1] - d[1] * BIG)
        b = (p[0] + d[0] * BIG, p[1] + d[1] * BIG)
        self.cuts.append([a, b, (b[0] + n[0] * BIG, b[1] + n[1] * BIG), (a[0] + n[0] * BIG, a[1] + n[1] * BIG)])

    def sides(self, lsb: float, rsb: float) -> None:
        self.lsb, self.rsb = lsb, rsb


def _rect(x0: float | None, y0: float | None, x1: float | None, y1: float | None) -> Path:
    p = Path()
    x0 = -BIG if x0 is None else x0
    y0 = -BIG if y0 is None else y0
    x1 = BIG if x1 is None else x1
    y1 = BIG if y1 is None else y1
    p.moveTo(x0, y0)
    p.lineTo(x1, y0)
    p.lineTo(x1, y1)
    p.lineTo(x0, y1)
    p.close()
    return p


def stroke_path(s: Stroke) -> Path:
    p = Path()
    for seg in s.segs:
        if seg[0] == 'M':
            p.moveTo(seg[1], seg[2])
        elif seg[0] == 'L':
            p.lineTo(seg[1], seg[2])
        else:
            p.cubicTo(*seg[1:])
    if s.closed:
        p.close()
    return p


def outline(g: Glyph) -> Path:
    """Stroke every skeleton line, cut it where asked, and weld the pieces into one shape."""
    total = Path()
    for s in g.strokes:
        p = stroke_path(s)
        join = {
            'miter': LineJoin.MITER_JOIN,
            'bevel': LineJoin.BEVEL_JOIN,
            'round': LineJoin.ROUND_JOIN,
        }[s.join]
        p.stroke(s.width or g.w, LineCap.BUTT_CAP, join, 40)
        p.simplify(fix_winding=True)
        if s.ycut != (None, None) or s.xcut != (None, None):
            p = op(p, _rect(s.xcut[0], s.ycut[0], s.xcut[1], s.ycut[1]), PathOp.INTERSECTION)
        total = op(total, p, PathOp.UNION)
    for poly in g.fills:
        p = Path()
        p.moveTo(*poly[0])
        for pt in poly[1:]:
            p.lineTo(*pt)
        p.close()
        total = op(total, p, PathOp.UNION)
    for poly in g.cuts:
        p = Path()
        p.moveTo(*poly[0])
        for pt in poly[1:]:
            p.lineTo(*pt)
        p.close()
        total = op(total, p, PathOp.DIFFERENCE)
    if g.xclip != (None, None) or g.yclip != (None, None):
        total = op(total, _rect(g.xclip[0], g.yclip[0], g.xclip[1], g.yclip[1]), PathOp.INTERSECTION)
    return total


def translate(p: Path, dx: float, dy: float = 0.0) -> Path:
    return p.transform(1, 0, 0, 1, dx, dy)


def shift_segs(segs: list[tuple], dx: float) -> list[tuple]:
    out = []
    for seg in segs:
        vals = list(seg[1:])
        for i in range(0, len(vals), 2):
            vals[i] += dx
        out.append((seg[0], *vals))
    return out
