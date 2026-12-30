"""San Mateo–Hayward Bridge (CA 92, 1967 / 2002), Werder Pier and the power line beside it.

Published (Wikipedia, "San Mateo–Hayward Bridge"): 11.3 km; high-rise spans from the San Mateo side 9 × 63 m, 7 × 89 m, 114 m,
229 m, 114 m, 7 × 89 m, 10 × 57–63 m, on two steel box girders; 41.0 m of clearance; low trestles to Hayward, one per
direction; Werder Pier 1236 m, 8.2 m wide. Lines: san_mateo.json (tools/geo/san_mateo_osm.py). Where the spans begin
(S0) and Werder Pier's line are read off the aerial photo. From photographs, estimates: girder depths, column and footing
sizes, the grade towards the middle, the trestles' height, the towers' heights and all colours.
Three untextured, vertex-coloured models (one draw call each, and one for the lit road). y = 0 is the sea.
Usage: Blender -b -P blender/landmarks/san_mateo.py -- [--only id,id]
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lmkit import HERE, material, reset_scene  # noqa: E402
from towers import Build, export_landmark  # noqa: E402

D = json.load(open(os.path.join(HERE, 'san_mateo.json')))
NAME = 'San Mateo Köprüsü'
ROAD, CONC, PIER, RED, STEEL = (0.17, 0.172, 0.175), (0.4, 0.395, 0.375), (0.5, 0.49, 0.455), (0.3, 0.085, 0.055), (0.42, 0.43, 0.42)
WET, LINE, OLD, TOWER = (0.11, 0.105, 0.09), (0.62, 0.62, 0.6), (0.2, 0.185, 0.165), (0.36, 0.38, 0.38)
SPANS = [63.4] * 9 + [89.0] * 7 + [114.3, 228.6, 114.3] + [89.0] * 7 + [60.0] * 10
S0, MAIN, CLEAR, SLAB = 93.0, (16, 17, 18), 41.0, 1.2          # metres from the map's bridge end; indices of the three long spans
MID, HAUNCH, LOW = 3.9, 8.5, 6.2                                # girder depth below the slab: usual, at the main piers; the trestles' road
TOP = CLEAR + MID + SLAB
WERDER = (70.0, 1303.0, 27.3, 8.2, 3.9)                         # from, to (along the bridge), metres to its south-east, width, height
GLOW = 0.05


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


class Line:
    """A polyline by distance along it."""

    def __init__(self, p):
        self.p, self.s = p, [0.0]
        for a, b in zip(p, p[1:]):
            self.s.append(self.s[-1] + dist(a, b))
        self.length = self.s[-1]

    def at(self, s):
        k = 0
        while k < len(self.p) - 2 and self.s[k + 1] < s:
            k += 1
        a, b, t = self.p[k], self.p[k + 1], (s - self.s[k]) / (self.s[k + 1] - self.s[k])
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)

    def near(self, q):
        best = (1e18, 0.0)
        for k, (a, b) in enumerate(zip(self.p, self.p[1:])):
            L = dist(a, b)
            t = min(1, max(0, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L / L))
            best = min(best, (dist(q, (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)), self.s[k] + L * t))
        return best[1]


EAST, WEST = Line(D['east']), Line(D['west'])


def centre():
    p = []
    for k in range(int(EAST.length // 20) + 1):
        a = EAST.at(k * 20)
        b = WEST.at(WEST.near(a))
        p.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
    return Line(p)


MIDLINE = centre()
PIERS = [S0]
for q in SPANS:
    PIERS.append(PIERS[-1] + q)
S1, CREST = PIERS[-1], (PIERS[MAIN[1]] + PIERS[MAIN[1] + 1]) / 2
END = MIDLINE.length


def road(s):
    """Height of the road: level, up at one grade, over the main span in a long curve, and the same down again."""
    def side(d, reach, low):                                    # d: metres from the crest
        sag, top = 160.0, 450.0
        g = (TOP - low) / (reach - sag / 2 - top / 2)
        if d < top:
            return TOP - g * d * d / 2 / top
        if d < reach - sag:
            return TOP - g * (d - top / 2)
        r = max(0.0, reach - d)
        return low + g * r * r / 2 / sag
    if s <= CREST:
        return side(CREST - s, CREST - S0 + 60, 6.75)
    if s < S1 + 60:
        return side(s - CREST, S1 + 60 - CREST, LOW)
    return LOW - 0.85 * max(0.0, (s - END + 260) / 260)         # down to the ground at Hayward


def depth(s):
    """Girder below the slab."""
    a, b = PIERS[MAIN[1]], PIERS[MAIN[1] + 1]
    t = min(abs(s - a), abs(s - b)) / 114.3
    if t < 1:
        return MID + (HAUNCH - MID) * (1 - t) ** 2
    return MID if PIERS[9] - 1 < s < PIERS[26] + 1 else 2.9


def path(line, a, b, step, extra=()):
    """[x, y, direction x, y, s] in Blender's frame (y north), every `step` metres and at `extra`."""
    n = max(1, round((b - a) / step))
    S = sorted({round(a + (b - a) * k / n, 2) for k in range(n + 1)} | {round(e, 2) for e in extra if a < e < b})
    out = []
    for s in S:
        p, q, r = line.at(s), line.at(s - 6), line.at(s + 6)
        L = dist(q, r)
        out.append((p[0], -p[1], (r[0] - q[0]) / L, -(r[1] - q[1]) / L, s))
    return out


class Sweep:
    """Cross-sections along a path: (metres to the left, height above the road) → quads. A section runs right to left on
    top, down on the left, left to right below: then the faces look outwards."""

    def __init__(self, p, z, o):
        self.p, self.z, self.o = p, [z(q[4]) for q in p], o

    def at(self, i, off, dz):
        x, y, dx, dy, _ = self.p[i]
        return (x - self.o[0] - dy * off, y + self.o[1] + dx * off, self.z[i] + dz)

    def strip(self, m, a, b, col):
        """a, b: (off, dz) or a function of s giving it."""
        f = lambda v, i: v(self.p[i][4]) if callable(v) else v
        for i in range(len(self.p) - 1):
            m.quad(self.at(i, *f(a, i)), self.at(i + 1, *f(a, i + 1)), self.at(i + 1, *f(b, i + 1)), self.at(i, *f(b, i)), col=col)


def frame(line, s, o):
    x, y, dx, dy, _ = path(line, s, s + 0.01, 1)[0]
    return (x - o[0], y + o[1]), (dx, dy), (-dy, dx)


def block(m, c, u, v, a, b, z0, z1, col, top=True):
    """a: half along the road, b: half across."""
    m.obox((c[0], c[1], (z0 + z1) / 2), (*u, 0), (*v, 0), (0, 0, 1), a, b, (z1 - z0) / 2, faces='xXyYZ' if top else 'xXyY', col=col)


def deck(b, lod, line, s0, s1, width, wall, slab, o, lanes, step, extra=()):
    """Road, edges and lane lines. width: metres or a function of s."""
    m, lit = b.mb['paint'], b.mb['lit']
    w = width if callable(width) else lambda s: width
    k = Sweep(path(line, s0, s1, step, extra), road, o)
    lit_ = lambda e: (lambda s: (e * (w(s) / 2 - 0.4), 0))
    k.strip(lit, lit_(-1), lit_(1), ROAD)
    for e in (-1, 1):
        q = [(lambda s, dz=dz: (e * w(s) / 2, dz)) for dz in (-slab, 0.95)]
        k.strip(m, *(q if e < 0 else q[::-1]), wall)
        if lod < 2:
            q = [(lambda s, dz=dz: (e * (w(s) / 2 - 0.4), dz)) for dz in (0, 0.95)]
            k.strip(m, *(q[::-1] if e < 0 else q), wall)
        if lod == 0:
            q = [(lambda s, f=f: (e * (w(s) / 2 - f), 0.95)) for f in (0, 0.4)]
            k.strip(m, *(q if e < 0 else q[::-1]), wall)
    k.strip(m, lambda s: (w(s) / 2, -slab), lambda s: (-w(s) / 2, -slab), CONC)
    if lod == 0:
        for off in lanes:
            k.strip(m, (off - 0.1, 0.05), (off + 0.1, 0.05), LINE)
    return k


def boxes(meta, line, s0, s1, width, slab, o, down=None, step=90):
    p = path(line, s0, s1, step)
    for a, q in zip(p, p[1:]):
        L = dist(a, q)
        w = width((a[4] + q[4]) / 2) if callable(width) else width
        za, zb = road(a[4]), road(q[4])
        top = 0.95
        low = -slab if down is None else down - (za + zb) / 2
        meta.obox(((a[0] + q[0]) / 2 - o[0], (a[1] + q[1]) / 2 + o[1], (za + zb) / 2 + (top + low) / 2), ((q[0] - a[0]) / L, (q[1] - a[1]) / L), w / 2, L / 2, (top - low) / 2, NAME, grade=(zb - za) / L)


def traffic(meta, line, s0, s1, offs, o, forward):
    p = Sweep(path(line, s0, s1, 60), road, o)
    for k, off in enumerate(offs):
        pts = [p.at(i, off, 0.02) for i in range(len(p.p))]
        meta.lane(pts if forward else pts[::-1], 28 - 3 * k, (30, 140))


def pylon(b, lod, p, h, o):
    """A lattice tower on its block: four legs, crossed bracing, three arms."""
    m, x, y = b.mb['paint'], p[0] - o[0], -p[1] + o[1]
    r0, r1, waist, w = h * 0.1, 1.3, h * 0.68, (0.38, 0.55, 0.9)[lod]
    r = lambda z: r0 + (r1 - r0) * min(1, z / waist)
    at = lambda sx, sy, z: (x + sx * r(z), y + sy * r(z), z + 3.0)
    C = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    for sx, sy in C:
        m.beam(at(sx, sy, 0), at(sx, sy, waist), w, w, caps=False, col=TOWER)
        m.beam(at(sx, sy, waist), at(sx, sy, h), w, w, caps=False, col=TOWER)
        m.box((x + sx * r0 - 2, y + sy * r0 - 2, -3), (x + sx * r0 + 2, y + sy * r0 + 2, 3.1), faces='xXyYZ', col=PIER)
    if lod < 2:
        for z in (0.7, 0.82, 0.94):
            m.beam((x - h * 0.13, y, z * h + 3), (x + h * 0.13, y, z * h + 3), w * 1.6, w * 1.6, caps=False, col=TOWER)
        Z = [waist * (1 - (1 - k / 5) ** 1.35) for k in range(6)] if lod == 0 else [0, waist * 0.5, waist]
        for a, c in zip(Z, Z[1:]):
            for (ax, ay), (bx, by) in zip(C, C[1:] + C[:1]):
                m.beam(at(ax, ay, a), at(bx, by, c), w * 0.6, w * 0.6, caps=False, col=TOWER)
                m.beam(at(bx, by, a), at(ax, ay, c), w * 0.6, w * 0.6, caps=False, col=TOWER)
    if b.meta:
        b.meta.box((x - r0 * 0.7, y - r0 * 0.7, -3), (x + r0 * 0.7, y + r0 * 0.7, waist * 0.6), 'Elektrik direği')
        b.meta.box((x - 2.4, y - 2.4, waist * 0.6), (x + 2.4, y + 2.4, h + 3), 'Elektrik direği')
        if h > 60:
            b.meta.light((x, y, h + 4), '#ff2a14', size=3.0, kind='warn', intensity=0.9)


def new(lid, lod):
    return Build(lid, NAME, lod, {'paint': material(f'{lid}_paint', color=(1, 1, 1), rough=0.8),
                                  'lit': material(f'{lid}_lamp_emit', color=(1, 1, 1), rough=0.85, emissive=(1.0, 0.7, 0.4), emissive_strength=GLOW)})


def highrise(lid, o):
    A = -10.0

    def build(lod):
        b = new(lid, lod)
        m = b.mb['paint']
        tall = [PIERS[k] + f * q for k, q in ((MAIN[0], 114.3), (MAIN[1], 228.6), (MAIN[2], 114.3)) for f in (0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875)]
        k = deck(b, lod, MIDLINE, A, S1, 25.0, RED, SLAB, o, (-10.9, -7.3, -3.7, 3.7, 7.3, 10.9), (30, 60, 110)[lod], tall if lod < 2 else tall[::4])
        if lod < 2:                                                          # the barrier between the directions
            for e in (-1, 1):
                q = [(e * 0.35, 0), (e * 0.2, 0.9)]
                k.strip(m, *(q if e < 0 else q[::-1]), CONC)
            k.strip(m, (-0.2, 0.9), (0.2, 0.9), CONC)
        below = lambda off: (lambda s: (off, -SLAB - depth(s)))
        for c, h in (((6.2, 2.7), (-6.2, 2.7)) if lod < 2 else ((0, 8.9),)):  # two box girders; far away one
            k.strip(m, (c + h, -SLAB), below(c + h), STEEL)
            k.strip(m, below(c + h), below(c - h), STEEL)
            k.strip(m, below(c - h), (c - h, -SLAB), STEEL)
        for n, s in enumerate(PIERS[1:-1], 1):
            big = n in (MAIN[1], MAIN[1] + 1)
            c, u, v = frame(MIDLINE, s, o)
            z = road(s) - SLAB - depth(s)
            for e in (-6.2, 6.2):
                q = (c[0] + v[0] * e, c[1] + v[1] * e)
                block(m, q, u, v, 2.6 if big else 1.25, 2.6 if big else 2.1, 2.5, z, PIER, top=False)
                if lod < 2:
                    m.cylinder((*q, -4), 5.0 if big else 4.0, 5.2, (12, 8)[lod], cap_top=False, col=WET)
                    m.cylinder((*q, 1.2), 5.0 if big else 4.0, 2.2, (12, 8)[lod], col=PIER)
                if b.meta:
                    b.meta.obox((*q, (z - 3) / 2), u, 2.6 if big else 2.1, 2.6 if big else 1.3, (z + 3) / 2, NAME)
            if big:                                                          # the fender around the channel piers
                block(m, c, u, v, 8.5, 21, -3, 2.6, OLD)
        W0, W1, off, w, h = WERDER                                           # what is left of the bridge of 1929
        p = Sweep(path(MIDLINE, W0, W1, (60, 150, 400)[lod]), lambda s: h, o)
        p.strip(m, (-off - w / 2, 0), (-off + w / 2, 0), OLD)
        for e in (-1, 1):
            q = [(-off + e * w / 2, dz) for dz in (-0.9, 0.9)]
            p.strip(m, *(q if e < 0 else q[::-1]), CONC)
            if lod == 0:
                q = [(-off + e * (w / 2 - 0.25), dz) for dz in (0, 0.9)]
                p.strip(m, *(q[::-1] if e < 0 else q), CONC)
        if lod < 2:
            gap = (15, 45)[lod]
            for n in range(1, int((W1 - W0) // gap)):
                c, u, v = frame(MIDLINE, W0 + n * gap, o)
                block(m, (c[0] - v[0] * off, c[1] - v[1] * off), u, v, 0.45, w / 2 - 0.4, -3, h - 0.9, CONC, top=False)
        for t in D['power'][:3]:
            pylon(b, lod, t, 88, o)
        n = int((S1 - 60) // 55)
        for i in range(n):                                                   # lamps on the middle barrier, an arm to each side
            s = 60 + i * 55
            c, u, v = frame(MIDLINE, s, o)
            z = road(s)
            if lod == 0:
                block(m, c, u, v, 0.14, 0.14, z + 0.9, z + 11.6, STEEL, top=False)
                m.obox((*c, z + 11.6), (*u, 0), (*v, 0), (0, 0, 1), 0.12, 2.6, 0.1, col=STEEL)
            if b.meta:
                b.meta.light((*c, z + 11.3), '#ffcf94', size=3.0, kind='lamp', intensity=0.8)
        if b.meta:
            boxes(b.meta, MIDLINE, A, S1, 25.0, 4.5, o, step=60)
            pz = path(MIDLINE, W0, W1, 310)
            for a, q in zip(pz, pz[1:]):
                L = dist(a, q)
                x, y = (a[0] + q[0]) / 2 + (a[3] * off), (a[1] + q[1]) / 2 - (a[2] * off)
                b.meta.obox((x - o[0], y + o[1], (h + 0.9 - 2) / 2), ((q[0] - a[0]) / L, (q[1] - a[1]) / L), w / 2, L / 2, (h + 0.9 + 2) / 2, 'Werder İskelesi')
            traffic(b.meta, MIDLINE, 0, S1, (-9.1, -5.5), o, True)
            traffic(b.meta, MIDLINE, 0, S1, (9.1, 5.5), o, False)
        return b
    return build


def trestle(lid, o, s0, s1, towers):
    """One roadway per direction, on piles; s: metres along the middle line."""
    def build(lod):
        b = new(lid, lod)
        m = b.mb['paint']
        for line, forward in ((EAST, True), (WEST, False)):
            a, e = (line.near(MIDLINE.at(s)) if s < END - 1 else line.length for s in (s0, s1))
            other = WEST if forward else EAST
            shift = a - s0                                                    # (this roadway's own distance runs a few metres off)
            gap = lambda s: dist(line.at(s), other.at(other.near(line.at(s))))
            width = lambda s: min(16.5, max(12.4, gap(s) - 2.4))
            deck(b, lod, line, a, e, width, CONC, 1.3, o, (-5.6, -1.9, 1.9, 5.6) if lod == 0 else (), (45, 90, 220)[lod])
            if lod < 2:
                for n in range(int((e - a) // 20) + 1):
                    s = a + 6 + n * 20
                    if s > e - 30:
                        break
                    c, u, v = frame(line, s, o)
                    z, w = road(s) - 1.3, width(s) / 2
                    if lod:                                                  # every row stays in its place, two piles for its four
                        for q in (0.67 * (w - 1.8), -0.67 * (w - 1.8)):
                            block(m, (c[0] + v[0] * q, c[1] + v[1] * q), u, v, 0.42, 0.84, -3, z, CONC, top=False)
                        continue
                    block(m, c, u, v, 0.6, w - 0.7, z - 1.1, z, CONC, top=False)
                    for k in range(4):
                        q = (w - 1.8) * (2 * k / 3 - 1)
                        block(m, (c[0] + v[0] * q, c[1] + v[1] * q), u, v, 0.42, 0.42, -3, z - 1.1, CONC, top=False)
            side = -1 if forward else 1                                       # lamps along the outer edge
            for n in range(int((e - a) // 75)):
                s = a + 37 + n * 75
                c, u, v = frame(line, s, o)
                z, q = road(s), side * (width(s) / 2 - 0.2)
                c = (c[0] + v[0] * q, c[1] + v[1] * q)
                if lod == 0:
                    block(m, c, u, v, 0.13, 0.13, z + 0.9, z + 10.8, STEEL, top=False)
                    m.obox((c[0] - v[0] * side * 1.4, c[1] - v[1] * side * 1.4, z + 10.8), (*u, 0), (*v, 0), (0, 0, 1), 0.1, 1.5, 0.09, col=STEEL)
                if b.meta:
                    b.meta.light((c[0] - v[0] * side * 2.6, c[1] - v[1] * side * 2.6, z + 10.6), '#ffcf94', size=3.0, kind='lamp', intensity=0.75)
            if b.meta:
                boxes(b.meta, line, a, e, width, 1.3, o, down=-2, step=280)
                traffic(b.meta, line, a, e, (-3.7, 0, 3.7)[:2] if forward else (3.7, 0), o, forward)
        for t in towers:
            pylon(b, lod, t, 55, o)
        return b
    return build


def jobs():
    half = (S1 + END) / 2
    T = D['power'][3:]
    cut = MIDLINE.at(half)[0]
    mid = lambda a, b: tuple(round((p + q) / 2) for p, q in zip(MIDLINE.at(a), MIDLINE.at(b)))
    o = {'smb_high': mid(0, S1), 'smb_mid': mid(S1, half), 'smb_east': mid(half, END)}
    f = {'smb_high': highrise('smb_high', o['smb_high']),
         'smb_mid': trestle('smb_mid', o['smb_mid'], S1, half, [t for t in T if t[0] < cut]),
         'smb_east': trestle('smb_east', o['smb_east'], half, END, [t for t in T if t[0] >= cut])}
    return {k: (lambda k=k: export_landmark(k, NAME, f[k], o[k], 0.0, [(0, 0)], dists=(1200, 5000) if k == 'smb_high' else (800, 3500), extra={'base': 'absolute'})) for k in f}


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    print('piers', [round(p) for p in PIERS], 'crest', round(CREST), 'length', round(END))
    for lid, fn in jobs().items():
        if only is None or lid in only:
            reset_scene()
            fn()
