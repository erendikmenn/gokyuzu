"""Bay Area sights that the city tiles showed as plain boxes: churches, stadiums, Golden Gate Park, Berkeley and Oakland.

One untextured, vertex-coloured model each (one draw call: landmarks.js collapseLod). Plans, sizes and headings come from
sights.json (tools/geo/sights_osm.py, OpenStreetMap). Local frame of a model: +Y along its front, z = 0 the ground there.

Heights (metres; "est." = estimated from photographs, no published figure found):
  Grace Cathedral        towers 53 (174 ft), fleche 75 (247 ft)            St Mary's Cathedral   58 (190 ft) + cross 16.8 (55 ft)
  St Ignatius            towers 61, dome 47 est.                           Saints Peter and Paul spires 58 est.
  Sather Tower           93.6 (307 ft), deck at 61 (200 ft)                Conservatory          18.3 (60 ft), 73 long (240 ft)
  Dutch Windmill         22.9 (75 ft), sails 31.1 across (102 ft)          Murphy Windmill       29 est., sails 34.7 (114 ft)
  Oakland Coliseum       deck radii from OSM, upper rim 22, Mount Davis 38 above the bay est.; Oakland Arena 33 est.
  Oakland City Hall      97.5 (320 ft)     Tribune Tower 93 (305 ft)       Christ the Light      41 (OSM)
  Oakland Temple         52 est.           Claremont Hotel tower 49 (160 ft)   de Young tower    43-51 (OSM), 44 used
  Academy of Sciences    roof 11 (OSM), its two hills 17 est.              Cow Palace            hall 24 est.
  Legion of Honor        walls 11.5 est.          Opera House and Veterans Building eaves 26 est., stage tower 44 (OSM)
  Davies Symphony Hall   40.5 est.                Asian Art Museum 29 est.              SFMOMA 60 (200 ft), brick part 33 est.
  Fort Mason             eaves 13 est.            Mission Dolores       towers 24 and 31, old mission ridge 13 est.
  Federal Building       71.3 (234 ft), fold +4 est.  Ghirardelli           sign letters 4.6 (15 ft), clock tower 27 est.
  Memorial Stadium       rim 21 above the field (the terrain's), press box 33 est.
Usage: Blender -b -P blender/landmarks/sights.py -- [--only id,id]
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from lmkit import HERE, material, reset_scene  # noqa: E402
from towers import Build, export_landmark  # noqa: E402

S = json.load(open(os.path.join(HERE, 'sights.json')))
DEG = math.pi / 180

GLASS, DARK, SHADE = (0.035, 0.05, 0.065), (0.03, 0.032, 0.035), (0.09, 0.09, 0.09)
CONC, PALE, CREAM, WHITE = (0.36, 0.355, 0.335), (0.62, 0.61, 0.57), (0.6, 0.54, 0.42), (0.76, 0.755, 0.73)
SLATE, COPPER, GOLD, BRICK = (0.14, 0.15, 0.16), (0.2, 0.42, 0.34), (0.72, 0.46, 0.09), (0.36, 0.22, 0.15)
SEAT, GRASS = (0.02, 0.085, 0.055), (0.1, 0.14, 0.05)


# ------------------------------------------------------------------------------------------------ parts
def mix(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def ngon(x, y, r, n, turn=0.0):
    return [(x + r * math.cos(turn + 2 * math.pi * k / n), y + r * math.sin(turn + 2 * math.pi * k / n)) for k in range(n)]


def ccw(p):
    return p if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) > 0 else p[::-1]


def local(name, h):
    """The mapped outline in a frame whose +Y points along heading h (degrees), counter-clockwise."""
    s, c = math.sin(h * DEG), math.cos(h * DEG)
    return ccw([(x * c + z * s, x * s - z * c) for x, z in S[name]['pts']])


def tower(mb, polys, zs, col, top=True):
    """Stacked rings with the same number of corners."""
    n = len(polys[0])
    for a, b, z0, z1 in zip(polys, polys[1:], zs, zs[1:]):
        for i in range(n):
            j = (i + 1) % n
            mb.quad((*a[i], z0), (*a[j], z0), (*b[j], z1), (*b[i], z1), col=col)
    if top:
        mb.polygon([(*p, zs[-1]) for p in polys[-1]], col=col)


def scaled(poly, k, about=(0, 0)):
    return [(about[0] + (x - about[0]) * k, about[1] + (y - about[1]) * k) for x, y in poly]


def cone(mb, x, y, z0, r, h, n, col, turn=0.0):
    p = ngon(x, y, r, n, turn)
    for i in range(n):
        mb.tri((*p[i], z0), (*p[(i + 1) % n], z0), (x, y, z0 + h), col=col)


def dome(mb, x, y, z0, r, h, n, col, rings=5, ribs=None):
    for k in range(rings):
        a, b = math.pi / 2 * k / rings, math.pi / 2 * (k + 1) / rings
        p, q = ngon(x, y, r * math.cos(a), n), ngon(x, y, r * math.cos(b), n)
        for i in range(n):
            j, c = (i + 1) % n, ribs if ribs and i % 2 else col
            z, w = z0 + h * math.sin(a), z0 + h * math.sin(b)
            if k == rings - 1:
                mb.tri((*p[i], z), (*p[j], z), (x, y, w), col=c)
            else:
                mb.quad((*p[i], z), (*p[j], z), (*q[j], w), (*q[i], w), col=c)


def gable(mb, x0, x1, y0, y1, z0, eave, ridge, wall, roof, along='y'):
    """A house with a ridge along y (or x)."""
    mb.prism(rect(x0, x1, y0, y1), z0, eave, top=False, col=wall)
    if along == 'y':
        m = (x0 + x1) / 2
        mb.quad((x1, y0, eave), (x1, y1, eave), (m, y1, ridge), (m, y0, ridge), col=roof)
        mb.quad((x0, y1, eave), (x0, y0, eave), (m, y0, ridge), (m, y1, ridge), col=roof)
        mb.tri((x0, y0, eave), (x1, y0, eave), (m, y0, ridge), col=wall)
        mb.tri((x1, y1, eave), (x0, y1, eave), (m, y1, ridge), col=wall)
    else:
        m = (y0 + y1) / 2
        mb.quad((x0, y0, eave), (x1, y0, eave), (x1, m, ridge), (x0, m, ridge), col=roof)
        mb.quad((x1, y1, eave), (x0, y1, eave), (x0, m, ridge), (x1, m, ridge), col=roof)
        mb.tri((x1, y0, eave), (x1, y1, eave), (x1, m, ridge), col=wall)
        mb.tri((x0, y1, eave), (x0, y0, eave), (x0, m, ridge), col=wall)


def openings(mb, a, b, z0, z1, n, rows=1, fw=0.45, fh=0.65, col=GLASS, e=0.08, arch=False, wall=None):
    """Windows on the wall from a to b (outside to the right): n across, `rows` up. With `wall`, one strip per row in the
    mean colour instead (for the middle detail level)."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    ux, uy, nx, ny = dx / L, dy / L, dy / L * e, -dx / L * e
    at = lambda s, z: (a[0] + ux * s + nx, a[1] + uy * s + ny, z)
    dz = (z1 - z0) / rows
    for r in range(rows):
        lo, hi = z0 + dz * (r + (1 - fh) / 2), z0 + dz * (r + (1 + fh) / 2)
        if wall is not None:
            m = L * (1 - fw) / 2 / n
            mb.quad(at(m, lo), at(L - m, lo), at(L - m, hi), at(m, hi), col=mix(wall, col, min(1, fw * 1.15)))
            continue
        for i in range(n):
            s0, s1 = L / n * (i + (1 - fw) / 2), L / n * (i + (1 + fw) / 2)
            if arch:
                m, k = (s0 + s1) / 2, min((s1 - s0) / 2, hi - lo)
                mb.quad(at(s0, lo), at(s1, lo), at(s1, hi - k), at(s0, hi - k), col=col)
                mb.quad(at(s0, hi - k), at(s1, hi - k), at(m + k * 0.55, hi - k * 0.2), at(m - k * 0.55, hi - k * 0.2), col=col)
                mb.tri(at(m - k * 0.55, hi - k * 0.2), at(m + k * 0.55, hi - k * 0.2), at(m, hi), col=col)
            else:
                mb.quad(at(s0, lo), at(s1, lo), at(s1, hi), at(s0, hi), col=col)


def sides(mb, poly, z0, z1, per, rows, lod, wall, least=4.0, **k):
    """Windows on every long enough side of a counter-clockwise plan, about `per` metres apart."""
    if lod == 2:
        return
    for a, b in zip(poly, poly[1:] + poly[:1]):
        L = math.dist(a, b)
        if L >= least:
            openings(mb, a, b, z0, z1, max(1, round(L / per)), rows, wall=wall if lod else None, **k)


def disc(mb, x, y, z, r, col, n=12, e=0.1):
    """A round window in a wall that faces +Y."""
    p = [(x - r * math.cos(2 * math.pi * k / n), y + e, z + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    for k in range(n):
        mb.tri_facing((x, y + e, z), p[k], p[(k + 1) % n], (0, 1, 0), col=col)


def cross(mb, x, y, z, h, col, t=0.35, wide=0.55):
    mb.box((x - t, y - t, z), (x + t, y + t, z + h), col=col)
    mb.box((x - h * wide / 2, y - t, z + h * 0.6), (x + h * wide / 2, y + t, z + h * 0.6 + 2 * t), col=col)


def start(lid, name, lod):
    b = Build(lid, name, lod, {'paint': material(f'{lid}_paint', color=(1, 1, 1), rough=0.7)})
    return b, b.mb['paint'], b.meta


# ------------------------------------------------------------------------------------------------ churches
def grace(lod):
    b, m, meta = start('grace_cathedral', 'Grace Katedrali', lod)
    wall, roof = CONC, SLATE
    gable(m, -8.8, 8.8, -39, 37, -8, 29, 38, wall, roof)
    m.prism(rect(-13, 13, -36, 36), -8, 14, col=mix(wall, roof, 0.4))                       # aisles
    gable(m, -22.5, 22.5, -19.5, -5.5, -8, 29, 37, wall, roof, 'x')                          # transept
    p = ngon(0, -39, 8.8, 12)
    m.prism(p, -8, 27, top=False, col=wall)
    cone(m, 0, -39, 27, 9.0, 8, 12, roof)
    for s in (-1, 1):
        x0, x1 = sorted((s * 4.6, s * 14))
        m.prism(rect(x0, x1, 35, 46), -8, 51.5, col=wall)
        if lod < 2:
            for x in (x0, x1):
                for y in (35, 46):
                    m.box((x - 0.9, y - 0.9, -8), (x + 0.9, y + 0.9, 53 if y > 40 else 52), col=mix(wall, WHITE, 0.12))
            for a, c in (((x1, 46), (x0, 46)), ((x0, 35), (x1, 35)), ((x1, 35), (x1, 46)), ((x0, 46), (x0, 35))):
                openings(m, a, c, 33, 50, 2, fw=0.42, fh=0.86, col=DARK, e=0.12, arch=lod == 0)
                openings(m, a, c, 20, 30, 3, fw=0.3, fh=0.7, col=SHADE, e=0.12, wall=wall if lod else None)
    m.prism(rect(-4.6, 4.6, 36, 44), -8, 34, top=False, col=wall)
    gable(m, -4.7, 4.7, 36, 44, 33.9, 34, 41, wall, roof)
    disc(m, 0, 44, 26, 3.9, (0.06, 0.07, 0.12), 8 if lod else 16)
    openings(m, (3, 44), (-3, 44), 0, 13, 1, fw=0.85, fh=1, col=DARK, arch=True)
    if lod < 2:
        for s in (-1, 1):
            q = [(s * 8.8, 35), (s * 8.8, -4)], [(s * 8.8, -21), (s * 8.8, -38)]
            for a, c in q:
                a, c = (c, a) if s > 0 else (a, c)
                n = max(2, round(math.dist(a, c) / 6.5))
                openings(m, a, c, 15, 28, n, fw=0.4, fh=0.85, col=GLASS, arch=lod == 0, wall=wall if lod else None)
                lo = min(a[1], c[1])
                for k in range(n + 1):
                    y = lo + math.dist(a, c) * k / n
                    m.box((min(s * 8.8, s * 13.6), y - 0.55, 13), (max(s * 8.8, s * 13.6), y + 0.55, 19), faces='xXyYZ', col=wall)
            openings(m, (s * 22.5, -5.5 if s < 0 else -19.5), (s * 22.5, -19.5 if s < 0 else -5.5), 8, 28, 1, fw=0.45, fh=0.8, col=GLASS, arch=True)
    m.prism(ngon(0, -12, 2.1, 6), 34, 46, col=roof)
    cone(m, 0, -12, 46, 2.3, 28.5, 6, roof)
    m.box((-0.12, -12.12, 74), (0.12, -11.88, 77), col=GOLD)
    if meta:
        meta.box((-13, -48, -8), (13, 36, 36), 'Grace Katedrali')
        meta.box((-22.5, -19.5, -8), (22.5, -5.5, 33), 'Grace Katedrali')
        meta.box((-14, 35, -8), (14, 46, 53), 'Grace Katedrali')
        meta.capsule((0, -12, 36), (0, -12, 74), 1.6, 'Grace Katedrali')
    return b


def stmary(lod):
    """Eight hyperbolic paraboloids: every level is a straight-sided star between the square below and the cross on top."""
    b, m, meta = start('st_marys_cathedral', 'St. Mary Katedrali', lod)
    H0, H1, A, ARM, IN = 13.5, 57.9, 19.6, 13.4, 0.9
    m.prism(rect(-31.4, 31.4, -31.4, 31.4), -6, 2.2, col=mix(PALE, BRICK, 0.35))
    m.prism(rect(-27, 27, -27, 27), 2, 10.4, top=False, col=GLASS)
    for i in (-1, 1):
        for j in (-1, 1):                    # the four pylons
            tower(m, [scaled(rect(-3.6, 3.6, -3.6, 3.6), k) for k in (1, 0.75, 1.9)], [2, 6, 10.4], CONC, False)
            v = m.v[-32:]
            m.v[-32:] = [(p[0] + i * 21, p[1] + j * 21, p[2]) for p in v]
    m.prism(rect(-31.4, 31.4, -31.4, 31.4), 10.4, H0, bottom=True, col=PALE)
    n = (7, 4, 2)[lod]

    def ring(t):
        z, mid, cor = H0 + (H1 - H0) * t, A + (ARM - A) * t, A + (IN - A) * t
        return [(x * mid, y * mid, z) if x * y == 0 else (x * cor, y * cor, z) for x, y in ((1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1))]
    for k in range(n):
        p, q = ring(k / n), ring((k + 1) / n)
        for i in range(8):
            j = (i + 1) % 8
            m.quad(p[i], p[j], q[j], q[i], col=WHITE)
    top = ring(1)
    for i in range(8):
        m.tri(top[i], top[(i + 1) % 8], (0, 0, H1), col=PALE)
    for x, y in ((1, 0), (0, 1), (-1, 0), (0, -1)):       # the coloured window up each arm
        w, e = 0.85, 0.25
        a, c = A + e, ARM + e
        P = lambda r, s, z: (x * r - y * s, y * r + x * s, z)
        m.quad(P(a, -w, H0), P(a, w, H0), P(c, w, H1), P(c, -w, H1), col=(0.05, 0.06, 0.16))
    cross(m, 0, 0, H1, 16.8, GOLD, 0.28, 0.36)
    if meta:
        meta.box((-31.4, -31.4, -6), (31.4, 31.4, H0), 'St. Mary Katedrali')
        meta.box((-15, -15, H0), (15, 15, 36), 'St. Mary Katedrali')
        for w, d in ((13.4, 5), (5, 13.4)):
            meta.box((-w, -d, 36), (w, d, H1), 'St. Mary Katedrali')
        meta.capsule((0, 0, H1), (0, 0, H1 + 16.8), 0.6, 'St. Mary Katedrali')
    return b


def ignatius(lod):
    b, m, meta = start('st_ignatius', 'St. Ignatius Kilisesi', lod)
    wall, roof = CREAM, (0.3, 0.16, 0.1)
    m.prism(rect(-22.5, 22.5, -30, 32), -4, 14, col=mix(wall, roof, 0.5))
    gable(m, -11.5, 11.5, -36, 36, -4, 23, 29, wall, roof)
    gable(m, -23.5, 23.5, -24, -8, -4, 21, 26, wall, roof, 'x')
    for s in (-1, 1):                                                       # the front towers
        x0, x1 = sorted((s * 12, s * 23))
        m.prism(rect(x0, x1, 28, 39), -4, 34, top=lod == 2, col=wall)        # (near, the white cornice below is the roof: two in one plane flicker)
        c = (s * 17.5, 33.5)
        m.prism(ngon(*c, 4.9, 8, math.pi / 8), 34, 46, col=wall)
        m.prism(ngon(*c, 3.6, 8, math.pi / 8), 46, 51, col=wall)
        dome(m, *c, 51, 3.7, 4.2, 8, COPPER, 3)
        cone(m, *c, 54.6, 0.9, 6.4, 6, COPPER)
        if lod < 2:
            sides(m, ngon(*c, 4.9, 8, math.pi / 8), 35, 45, 4, 1, lod, wall, 2, fw=0.45, fh=0.8, col=DARK, arch=True)
            sides(m, rect(x0, x1, 28, 39), 4, 31, 5, 3, lod, wall, fw=0.3, fh=0.5)
            m.prism(rect(x0 - 0.5, x1 + 0.5, 27.5, 39.5), 32.6, 34, col=WHITE)
    gable(m, -12, 12, 33, 38.6, -4, 24, 31, wall, roof)
    if lod < 2:
        for k in range(5):
            m.cylinder((-9 + 4.5 * k, 39.3, 0), 0.75, 13, 6, cap_top=False, col=WHITE, smooth=False)
        m.box((-11.5, 38.4, 13), (11.5, 40.2, 15), col=WHITE)
        openings(m, (10, 38.6), (-10, 38.6), 0, 12, 3, fw=0.5, fh=0.8, col=DARK, arch=True)
        openings(m, (9, 38.6), (-9, 38.6), 16, 23, 3, fw=0.4, fh=0.8, arch=True)
        for s in (-1, 1):
            q = ((s * 11.5, 28), (s * 11.5, -7))
            openings(m, *(q if s < 0 else q[::-1]), 15, 22, 6, fw=0.4, fh=0.8, arch=lod == 0, wall=wall if lod else None)
            q = ((s * 22.5, 28), (s * 22.5, -7))
            openings(m, *(q if s < 0 else q[::-1]), 3, 12, 6, fw=0.35, fh=0.75, arch=lod == 0, wall=wall if lod else None)
    n = (16, 10, 8)[lod]                                                     # dome over the crossing
    m.prism(ngon(0, -16, 8.6, n), 22, 33, col=wall)
    sides(m, ngon(0, -16, 8.6, n), 25, 32, 4, 1, lod, wall, 2, fw=0.4, fh=0.8, arch=lod == 0)
    dome(m, 0, -16, 33, 8.9, 9.5, n, COPPER, 4)
    m.prism(ngon(0, -16, 1.3, 6), 42, 45.5, col=wall)
    cone(m, 0, -16, 45.5, 1.4, 3, 6, COPPER)
    if meta:
        meta.box((-23, -36, -4), (23, 39, 24), 'St. Ignatius Kilisesi')
        meta.box((-8.6, -24.6, 24), (8.6, -7.4, 42), 'St. Ignatius Kilisesi')
        for s in (-1, 1):
            meta.box((s * 17.5 - 5, 28.5, 24), (s * 17.5 + 5, 38.5, 55), 'St. Ignatius Kilisesi')
    return b


def peter_paul(lod):
    b, m, meta = start('sts_peter_paul', 'Aziz Petrus ve Pavlus Kilisesi', lod)
    wall, roof, white = (0.74, 0.73, 0.68), (0.3, 0.17, 0.12), WHITE
    gable(m, -14, 14, -24, 21, -5, 17, 24, wall, roof)
    for s in (-1, 1):
        x0, x1 = sorted((s * 7.6, s * 16.6))
        m.prism(rect(x0, x1, 15, 24), -5, 26, col=wall)
        c = (s * 12.1, 19.5)
        gable(m, x0, x1, 15, 24, 25.9, 26, 29.5, white, white)
        m.prism(rect(c[0] - 3.4, c[0] + 3.4, 16.1, 22.9), 26, 36, col=white)
        if lod < 2:
            sides(m, rect(c[0] - 3.4, c[0] + 3.4, 16.1, 22.9), 27.5, 35, 9, 1, lod, white, fw=0.5, fh=0.85, col=DARK, arch=True)
            for i in (-1, 1):
                for j in (-1, 1):
                    cone(m, c[0] + i * 3.4, 19.5 + j * 3.4, 33, 0.9, 7.5, 4, white, math.pi / 4)
        m.prism(ngon(*c, 2.3, 8), 36, 44, col=white)
        sides(m, ngon(*c, 2.3, 8), 37.5, 43, 3, 1, lod, white, 1.5, fw=0.45, fh=0.85, col=DARK)
        cone(m, *c, 44, 2.4, 11.5, 8, white)
        cross(m, *c, 55.3, 2.7, GOLD, 0.12)
    gable(m, -7.7, 7.7, 16, 23.4, -5, 21, 29, wall, roof)
    disc(m, 0, 23.4, 19, 2.6, GLASS, 8 if lod else 14)
    openings(m, (3.6, 23.4), (-3.6, 23.4), 0, 9.5, 1, fw=0.8, fh=1, col=DARK, arch=True)
    cross(m, 0, 22.8, 29, 3.2, GOLD, 0.15)
    if lod < 2:
        m.box((-16.8, 15, 13.4), (16.8, 24.3, 14.4), col=white)
        openings(m, (16.6, 24), (7.6, 24), 0, 22, 1, 3, fw=0.4, fh=0.5, wall=wall if lod else None)
        openings(m, (-7.6, 24), (-16.6, 24), 0, 22, 1, 3, fw=0.4, fh=0.5, wall=wall if lod else None)
        for s in (-1, 1):
            q = ((s * 14, 14), (s * 14, -23))
            openings(m, *(q if s < 0 else q[::-1]), 4, 15, 7, fw=0.4, fh=0.8, arch=lod == 0, wall=wall if lod else None)
    if meta:
        meta.box((-16.6, -24, -5), (16.6, 24, 25), 'Aziz Petrus ve Pavlus Kilisesi')
        for s in (-1, 1):
            meta.box((s * 12.1 - 3.4, 16.1, 25), (s * 12.1 + 3.4, 22.9, 46), 'Aziz Petrus ve Pavlus Kilisesi')
            meta.capsule((s * 12.1, 19.5, 46), (s * 12.1, 19.5, 57), 0.8, 'Aziz Petrus ve Pavlus Kilisesi')
    return b


def dolores(lod):
    """The basilica (towers unequal, the high one to the north) and the old adobe mission beside it."""
    b, m, meta = start('mission_dolores', 'Mission Dolores Bazilikası', lod)
    wall, trim, roof, cap = (0.66, 0.51, 0.39), (0.74, 0.61, 0.48), (0.36, 0.14, 0.075), (0.27, 0.42, 0.33)
    gable(m, -9.5, 9.5, -25, 26, -3, 13, 18, wall, roof)
    gable(m, -14.5, 14.5, -17, -5, -3, 12, 16.5, wall, roof, 'x')
    for s, zs in ((1, (16.5, 22.5)), (-1, (18, 24, 29))):
        x0, x1 = sorted((s * 8, s * 15.2))
        c = (s * 11.6, 25)
        m.prism(rect(x0, x1, 21, 29), -3, zs[0], col=wall)
        r = 3.3
        for z0, z1 in zip(zs, zs[1:]):                                       # belfries, each narrower than the one below
            o = ngon(*c, r, 8, math.pi / 8)
            m.prism(o, z0, z1, col=wall)
            sides(m, o, z0 + 0.6, z1 - 0.8, 3, 1, lod, wall, 1.2, fw=0.5, fh=0.9, col=DARK, arch=lod == 0)
            if lod < 2:
                m.prism(ngon(*c, r + 0.45, 8, math.pi / 8), z1 - 0.7, z1, col=trim)
            r *= 0.76
        dome(m, *c, zs[-1], r * 1.25, r * 1.2, 8, cap, 3)
        m.box((c[0] - 0.3, c[1] - 0.3, zs[-1] + r), (c[0] + 0.3, c[1] + 0.3, zs[-1] + r * 1.2 + 2), col=cap)
        if lod < 2:
            m.box((x0 - 0.4, 20.6, zs[0] - 1), (x1 + 0.4, 29.4, zs[0] + 0.1), col=trim)
            m.box((x0 - 0.2, 20.8, 9), (x1 + 0.2, 29.2, 9.6), col=trim)
            for q in (((x1, 29), (x0, 29)), ((s * 15.2, 21), (s * 15.2, 29))[::s]):
                openings(m, *q, 10.5, zs[0] - 1.5, 1, 1, fw=0.3, fh=0.85, col=DARK, arch=lod == 0)
    m.prism(rect(-8, 8, 24, 28.6), -3, 19, col=wall)
    openings(m, (6, 28.6), (-6, 28.6), 0, 8, 3, 1, fw=0.6, fh=0.85, col=DARK, arch=True)
    openings(m, (4, 28.6), (-4, 28.6), 9, 17, 1, 1, fw=0.45, fh=0.85, col=DARK, arch=True)
    if lod < 2:
        m.polygon([(-8, 28.6, 19), (8, 28.6, 19), (5.5, 28.6, 20.6), (3, 28.6, 21), (0, 28.6, 23.6), (-3, 28.6, 21), (-5.5, 28.6, 20.6)][::-1], col=trim)
        m.polygon([(-8, 28.2, 19), (8, 28.2, 19), (5.5, 28.2, 20.6), (3, 28.2, 21), (0, 28.2, 23.6), (-3, 28.2, 21), (-5.5, 28.2, 20.6)], col=trim)
        m.box((-8, 28.3, 8.4), (8, 29.1, 9), col=trim)
        for x in (-7.2, -2.6, 2.6, 7.2):
            m.box((x - 0.35, 28.4, 0), (x + 0.35, 29.2, 18), col=trim)
        for s in (-1, 1):
            q = ((s * 9.5, 20), (s * 9.5, -4))
            openings(m, *(q if s < 0 else q[::-1]), 3, 11, 5, fw=0.4, fh=0.75, arch=lod == 0, wall=wall if lod else None)
    dome(m, 0, -11, 15.5, 5.5, 6.5, 8 if lod else 12, cap, 3)
    # the old mission (1791), turned 3 degrees from the basilica
    k, w = math.radians(-3.1), WHITE
    P = lambda x, y, z: (21.9 + x * math.cos(k) - y * math.sin(k), 13.1 + x * math.sin(k) + y * math.cos(k), z)
    x0, x1, xm, y0, y1 = -7.3, 6.1, -0.6, -24.5, 22.4
    for a, c in (((x0, y1), (x0, y0)), ((x1, y0), (x1, y1))):
        m.quad(P(*a, -3), P(*c, -3), P(*c, 9), P(*a, 9), col=w)
    m.polygon([P(x0, y0, -3), P(x1, y0, -3), P(x1, y0, 9), P(xm, y0, 13), P(x0, y0, 9)], col=w)
    m.polygon([P(x1, y1, -3), P(x0, y1, -3), P(x0, y1, 9), P(xm, y1, 13), P(x1, y1, 9)], col=w)
    e = 1.3                                                                  # the roof juts out over the front
    m.quad(P(x1 + 0.6, y0, 8.7), P(x1 + 0.6, y1 + e, 8.7), P(xm, y1 + e, 13.1), P(xm, y0, 13.1), col=roof)
    m.quad(P(x0 - 0.6, y1 + e, 8.7), P(x0 - 0.6, y0, 8.7), P(xm, y0, 13.1), P(xm, y1 + e, 13.1), col=roof)
    if lod == 0:
        q = lambda a, c, z0, z1, col, d=0.1: m.quad(P(c, y1 + d, z0), P(a, y1 + d, z0), P(a, y1 + d, z1), P(c, y1 + d, z1), col=col)
        q(xm - 1.3, xm + 1.3, 0, 4.2, DARK)
        q(x0 + 0.4, x1 - 0.4, 6.2, 6.7, (0.16, 0.09, 0.06), 0.9)             # balcony
        for x in (-4.9, -3.4, 2.2, 3.7):
            m.obox(P(x, y1 + 0.4, 3), (math.cos(k), math.sin(k), 0), (-math.sin(k), math.cos(k), 0), (0, 0, 1), 0.5, 0.45, 3.2, faces='xXY', col=w)
    if meta:
        meta.box((-14.5, -26, -3), (14.5, 29, 17), 'Mission Dolores Bazilikası')
        meta.box((-15.2, 21.5, 17), (-8, 28.5, 31), 'Mission Dolores Bazilikası')
        meta.box((8, 21.5, 17), (15.2, 28.5, 24.5), 'Mission Dolores Bazilikası')
        meta.box((15.2, -11.5, -3), (28.2, 35.5, 11.5), 'Mission Dolores')
    return b


# ------------------------------------------------------------------------------------------------ Golden Gate Park
def conservatory(lod):
    b, m, meta = start('conservatory', 'Çiçek Serası (Conservatory of Flowers)', lod)
    pane, rib = (0.5, 0.56, 0.55), (0.8, 0.81, 0.79)
    seg = (6, 4, 3)[lod]

    def vault(x0, x1, y0, y1, h, along, bays):
        """A Tudor-arched glass wing on its low wall; white ribs between the bays."""
        r = ((y1 - y0) if along == 'x' else (x1 - x0)) / 2
        m.prism(rect(x0, x1, y0, y1), -1.5, 1.2, col=rib)
        pr = [(r * math.cos(math.pi * k / seg), 1.2 + (h - 1.2) * math.sin(math.pi * k / seg) ** 0.8) for k in range(seg + 1)]
        L0, L1, c = (x0, x1, (y0 + y1) / 2) if along == 'x' else (y0, y1, (x0 + x1) / 2)
        P = (lambda s, u, z: (s, c + u, z)) if along == 'x' else (lambda s, u, z: (c - u, s, z))
        bays = 1 if lod else bays
        for i in range(bays):
            a, d = L0 + (L1 - L0) * i / bays, L0 + (L1 - L0) * (i + 1) / bays
            cut = [(a, d, pane if lod == 0 else mix(pane, rib, 0.35))] if lod else [(a, a + 0.45, rib), (a + 0.45, d, pane)]
            for p, q, col in cut:
                for (u0, z0), (u1, z1) in zip(pr[:-1], pr[1:]):
                    m.quad(P(q, u0, z0), P(p, u0, z0), P(p, u1, z1), P(q, u1, z1), col=col)
        for s in (L0, L1):
            f = [P(s, u, z) for u, z in pr]
            for k in range(1, len(f) - 1):
                m.tri_facing(f[0], f[k], f[k + 1], (np.array(P(s, 0, 0)) - np.array(P((L0 + L1) / 2, 0, 0))), col=mix(pane, rib, 0.5))
    for s in (-1, 1):
        x0, x1 = sorted((s * 7, s * 30))
        vault(x0, x1, -9.5, -0.5, 8, 'x', 9)
        x0, x1 = sorted((s * 28, s * 37.2))
        vault(x0, x1, -9.5, 11, 8, 'y', 7)
        n = 8
        m.prism(ngon(s * 32.6, -5, 3, n), 6.5, 9.4, col=rib)
        dome(m, s * 32.6, -5, 9.4, 3.1, 2.8, n, rib, 3, pane)
    n = (16, 12, 8)[lod]
    m.prism(ngon(0, -4, 10.6, 8, math.pi / 8), -1.5, 5, top=False, col=mix(pane, rib, 0.4))
    tower(m, [ngon(0, -4, r, 8, math.pi / 8) for r in (10.6, 9.4, 6.8)], [5, 8.6, 10], pane, False)
    m.prism(ngon(0, -4, 6.6, n), 9.6, 12, col=rib)
    dome(m, 0, -4, 12, 6.7, 5.4, n, pane if lod == 0 else mix(pane, rib, 0.4), 5 if lod == 0 else 3, rib if lod == 0 else None)
    m.box((-0.15, -4.15, 17.2), (0.15, -3.85, 19.4), col=GOLD)
    vault(-3.4, 3.4, 4, 14, 6.5, 'y', 4)
    if meta:
        meta.clear(rect(-41, 41, -14, 62))                                    # the flower beds in front
        meta.box((-37.2, -9.5, -1.5), (37.2, 0, 7.5), 'Çiçek Serası')
        for s in (-1, 1):
            meta.box((s * 32.6 - 4.6, 0, -1.5), (s * 32.6 + 4.6, 11, 7.5), 'Çiçek Serası')
        meta.box((-7.5, -11.5, -1.5), (7.5, 3.5, 16), 'Çiçek Serası')
    return b


def windmill(lid, name, r0, r1, h, gallery, gz, span, cap):
    def build(lod):
        b, m, meta = start(lid, name, lod)
        shingle, iron = (0.1, 0.078, 0.06), (0.12, 0.11, 0.1)
        n = (12, 8, 6)[lod]
        body = h - 3.4
        tower(m, [ngon(0, 0, r, n) for r in (r0 * 1.05, r0, r0 + (r1 - r0) * 0.4, r1)], [-1.5, 2.5, body * 0.45, body], shingle, False)
        dome(m, 0, 0, body, r1 * 1.12, 3.4, n, cap, 3)
        m.prism(ngon(0, 0, r1 * 1.12, n), body - 0.5, body, bottom=True, top=False, col=cap)
        if lod < 2:
            k = 16 if lod == 0 else 10
            o, i = ngon(0, 0, gallery, k), ngon(0, 0, r0 * 0.8, k)
            for a in range(k):
                c = (a + 1) % k
                m.quad((*i[a], gz), (*o[a], gz), (*o[c], gz), (*i[c], gz), col=iron)
                m.quad((*i[c], gz - 0.25), (*o[c], gz - 0.25), (*o[a], gz - 0.25), (*i[a], gz - 0.25), col=iron)
                m.quad((*o[a], gz - 0.25), (*o[c], gz - 0.25), (*o[c], gz), (*o[a], gz), col=iron)
                m.beam((*o[a], gz + 1.1), (*o[c], gz + 1.1), 0.12, 0.12, col=WHITE)
                if a % 2 == 0:
                    m.beam((*o[a], gz), (*o[a], gz + 1.1), 0.12, 0.12, col=WHITE)
                    m.beam((o[a][0] * 0.95, o[a][1] * 0.95, gz - 0.2), (o[a][0] * r0 / gallery, o[a][1] * r0 / gallery, gz - 4.2), 0.25, 0.25, col=iron)
            for z in (gz + 3, gz + 8):
                rr = r0 + (r1 - r0) * z / body
                m.box((-0.5, rr * 0.93, z), (0.5, rr * 1.02, z + 1.4), col=GLASS)
        hub = np.array((0.0, r1 * 1.12 + 1.6, body + 0.6))
        m.beam((0, 0, body + 0.6), tuple(hub), 0.6, 0.6, col=iron)
        sail, L = (0.55, 0.53, 0.48), span / 2
        for k in range(4):
            a = 0.42 + k * math.pi / 2
            d, e = np.array((math.sin(a), 0, math.cos(a))), np.array((math.cos(a), 0, -math.sin(a)))
            m.beam(tuple(hub), tuple(hub + d * L), 0.34, 0.34, up=(0, 1, 0), col=sail)
            if lod == 2:
                q = [hub + d * L * 0.2 + e * 0.1, hub + d * L + e * 0.1, hub + d * L + e * 1.4, hub + d * L * 0.2 + e * 1.4]
                m.quad(*map(tuple, q), col=sail)
                m.quad(*map(tuple, q[::-1]), col=sail)
                continue
            m.beam(tuple(hub + d * L * 0.17 + e * 2.1), tuple(hub + d * L + e * 2.1), 0.12, 0.12, up=(0, 1, 0), col=sail)
            m.beam(tuple(hub + d * L * 0.17 + e * 1.05), tuple(hub + d * L + e * 1.05), 0.08, 0.08, up=(0, 1, 0), col=sail) if lod == 0 else None
            for i in range(14 if lod == 0 else 6):
                t = 0.17 + 0.83 * i / (13 if lod == 0 else 5)
                m.beam(tuple(hub + d * L * t - e * 0.5), tuple(hub + d * L * t + e * 2.1), 0.1, 0.1, up=(0, 1, 0), caps=False, col=sail)
        y = -r1 * 1.12                                                       # fantail
        m.beam((0, 0, body + 1.2), (0, y - 4.2, body + 0.8), 0.45, 0.45, col=iron)
        m.beam((0, y - 3.6, body + 0.8), (0, y - 3.6, body + 5), 0.25, 0.25, up=(0, 1, 0), col=iron)
        for k in range(6 if lod < 2 else 2):
            a = k * math.pi / (6 if lod < 2 else 2)
            m.beam((-0.1, y - 3.6 - 2 * math.cos(a), body + 5 - 2 * math.sin(a)), (0.1, y - 3.6 + 2 * math.cos(a), body + 5 + 2 * math.sin(a)), 0.5, 0.08, up=(1, 0, 0), col=WHITE)
        if meta:
            meta.clear(ngon(0, 6, 26, 12))
            meta.capsule((0, 0, 0), (0, 0, h - r1), (r0 + r1) / 2, name, solid=True)
            meta.box((-span * 0.36, float(hub[1]) - 0.5, float(hub[2]) - span * 0.36), (span * 0.36, float(hub[1]) + 0.5, float(hub[2]) + span * 0.36), name)
        return b
    return build


def academy(lod):
    """The planted roof with its two hills and round skylights, a glass ring of solar panels, glass and concrete walls."""
    b, m, meta = start('academy_of_sciences', 'California Bilimler Akademisi', lod)
    X, Y, H = 80.6, 51.3, 11.0
    hills = [(-30, 0, 19, 6.4), (30, 0, 19, 6.4), (0, 0, 9, 1.6), (-52, 26, 9, 2), (52, -26, 9, 2), (52, 26, 9, 2), (-52, -26, 9, 2)]
    nx, ny = ((30, 20), (18, 12), (9, 6))[lod]
    fx, fy = X - 9, Y - 9

    def z(x, y):
        return H + 0.4 + sum(h * math.exp(-((x - a) ** 2 + (y - c) ** 2) / (r * r) * 1.6) for a, c, r, h in hills) * min(1, (fx - abs(x)) / 6 + 0.02, (fy - abs(y)) / 6 + 0.02)
    g = [[(-fx + 2 * fx * i / nx, -fy + 2 * fy * j / ny) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            q = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]
            m.quad(*[(x, y, z(x, y)) for x, y in q], col=mix((0.13, 0.145, 0.055), (0.165, 0.155, 0.068), ((i * 7 + j * 13) % 10) / 10))
    if lod < 2:
        for a, c, r, h in hills[:2]:                                         # portholes on the slopes
            for ring, k in ((0.0, 1), (0.42, 7), (0.72, 12)):
                for i in range(k):
                    t = 2 * math.pi * i / k
                    x, y = a + r * ring * math.cos(t), c + r * ring * math.sin(t)
                    e = 0.9
                    m.quad(*[(x + u, y + v, z(x + u, y + v) + 0.18) for u, v in ((-e, -e), (e, -e), (e, e), (-e, e))], col=(0.3, 0.36, 0.38))
    for x0, x1, y0, y1 in ((-X, X, fy, Y), (-X, X, -Y, -fy), (-X, -fx, -fy, fy), (fx, X, -fy, fy)):        # the canopy
        m.box((x0, y0, H - 0.4), (x1, y1, H + 0.3), col=(0.1, 0.13, 0.19))
    m.prism(rect(-fx, fx, -fy, fy), -4, H, top=False, col=(0.3, 0.33, 0.33))
    if lod < 2:
        sides(m, rect(-fx, fx, -fy, fy), 0.5, H - 0.6, 7, 1, lod, (0.3, 0.33, 0.33), fw=0.82, fh=0.94, col=GLASS)
        for x in np.linspace(-X + 1.5, X - 1.5, 12):
            for y in (-Y + 1.5, Y - 1.5):
                m.box((x - 0.25, y - 0.25, -4), (x + 0.25, y + 0.25, H - 0.4), faces='xXyY', col=WHITE)
    if meta:
        meta.clear(rect(-X - 3, X + 3, -Y - 3, Y + 6))
        meta.box((-X, -Y, -4), (X, Y, H + 0.5), 'California Bilimler Akademisi')
        for a, c, r, h in hills[:2]:
            meta.box((a - 9, c - 9, H), (a + 9, c + 9, H + h * 0.8), 'California Bilimler Akademisi')
    return b


def deyoung(lod):
    """The museum's low copper building with its slit courts and the tower that turns as it rises."""
    b, m, meta = start('de_young', 'de Young Müzesi', lod)
    cu, dark = (0.2, 0.12, 0.075), (0.11, 0.07, 0.05)
    A = S['deyoung']
    p = ccw([(x, -z) for x, z in A['pts']])
    m.prism(p, -6, 11, top=False, col=cu)
    if lod < 2:
        sides(m, p, 1, 7, 9, 1, lod, cu, 14, fw=0.6, fh=0.8, col=GLASS)
        for q in A['holes']:
            q = ccw([(x, -z) for x, z in q])
            for a, c in zip(q, q[1:] + q[:1]):
                m.quad((*c, 0), (*a, 0), (*a, 11), (*c, 11), col=dark)
    for t in A['roof']:
        m.tri_facing(*[(x, -z, 11) for x, z in t], (0, 0, 1), col=mix(cu, (0.3, 0.3, 0.28), 0.45))
    base, top = (ccw([(S[k]['c'][0] - A['c'][0] + x, A['c'][1] - S[k]['c'][1] - z) for x, z in S[k]['pts']]) for k in ('deyoung_base', 'deyoung_top'))
    n = 24                                                                  # both plans by angle, so that one turns into the other
    o = tuple(np.mean(top, axis=0))

    def by_angle(poly):
        out = []
        for k in range(n):
            d = (math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n))
            best = 0
            for a, c in zip(poly, poly[1:] + poly[:1]):
                e = (c[0] - a[0], c[1] - a[1])
                det = d[0] * -e[1] + e[0] * d[1]
                if abs(det) > 1e-9:
                    w = (a[0] - o[0], a[1] - o[1])
                    r, t = (w[0] * -e[1] + e[0] * w[1]) / det, (d[0] * w[1] - d[1] * w[0]) / det
                    if r > 0 and -1e-6 <= t <= 1 + 1e-6:
                        best = max(best, r)
            out.append((o[0] + d[0] * best, o[1] + d[1] * best))
        return out
    B, T = by_angle(base), by_angle(top)
    ring = lambda t: [(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t) for a, c in zip(B, T)][::(1, 1, 2)[lod]]
    k = (6, 3, 1)[lod]
    tower(m, [ring(i / k) for i in range(k + 1)], [-4 + 48 * i / k for i in range(k + 1)], cu)
    if lod < 2:
        tower(m, [scaled(ring(t), 1.012, o) for t in (0.86, 0.94)], [-4 + 48 * t for t in (0.86, 0.94)], GLASS, False)
    if meta:
        meta.clear(scaled(p, 1.05))
        a = A['axis'] * DEG
        meta.obox((0, 0, 2.5), (math.sin(a), math.cos(a)), A['size'][1] / 2 - 3, A['size'][0] / 2 - 3, 8.5, 'de Young Müzesi')
        meta.obox((*map(float, o), 20), (math.sin(-12 * DEG), math.cos(-12 * DEG)), 6, 17, 24, 'de Young Müzesi')
    return b


def legion(lod):
    """California Palace of the Legion of Honor: a court of columns, open to the north-east through a triumphal arch."""
    b, m, meta = start('legion_of_honor', 'Legion of Honor Müzesi', lod)
    A, g = S['legion'], (0.6, 0.57, 0.49)
    h = A['axis'] * DEG
    s, c = math.sin(h), math.cos(h)
    fr = lambda pts: ccw([(x * c + z * s, x * s - z * c) for x, z in pts])
    p, q = fr(A['pts']), fr(A['holes'][0])
    H = 11.5
    m.prism(p, -5, H, top=False, col=g)
    x0, x1, y0, y1 = (f(v[i] for v in q) for i, f in ((0, min), (0, max), (1, min), (1, max)))
    X0, X1, Y0, Y1 = (f(v[i] for v in p) for i, f in ((0, min), (0, max), (1, min), (1, max)))
    e = 5                                                                    # depth of the colonnades
    roof = (0.42, 0.41, 0.39)
    back = Y0 + 5.7                                                          # the rear wall; the apse stands out from it
    for a0, a1, b0, b1 in ((X0 + 0.6, x0, back, Y1 - 0.4), (x1, X1 - 0.6, back, Y1 - 0.4), (x0, x1, back, y0), (x0, x1, y1, Y1 - 0.4)):
        m.box((a0, b0, 0), (a1, b1, H), faces='xXyYZ', col=roof if lod == 2 else mix(roof, g, 0.3))
    m.polygon([(x, y, H) for x, y in p if y < back + 0.3 and abs(x) < 8], 4.0, col=roof if lod == 2 else mix(roof, g, 0.3))
    if lod < 2:
        m.box((X0 + 6, Y0 + 14, H), (x0 - 5, Y1 - 6, H + 2.2), faces='xXyYZ', col=(0.3, 0.34, 0.35))    # skylights
        m.box((x1 + 5, Y0 + 14, H), (X1 - 6, Y1 - 6, H + 2.2), faces='xXyYZ', col=(0.3, 0.34, 0.35))
        n = 6 if lod else 8
        for (ax, ay), (bx, by), k in (((x0 + e, y0 + e), (x0 + e, y1), 9), ((x1 - e, y0 + e), (x1 - e, y1), 9), ((x0 + e, y0 + e), (x1 - e, y0 + e), 5)):
            for i in range(k):
                x, y = ax + (bx - ax) * i / (k - 1), ay + (by - ay) * i / (k - 1)
                m.cylinder((x, y, -0.5), 0.55, 8.7, n, cap_top=False, col=mix(g, WHITE, 0.4), smooth=False)
        for a0, a1, b0, b1 in ((x0, x0 + e + 0.8, y0, y1), (x1 - e - 0.8, x1, y0, y1), (x0 + e, x1 - e, y0, y0 + e + 0.8)):
            m.box((a0, b0, 8.2), (a1, b1, 9.8), col=g)
        w = 13                                                               # the entrance screen with its arch
        m.box((-w / 2, Y1 - 2, 0), (w / 2, Y1 + 1.2, H + 3), col=mix(g, WHITE, 0.2))
        openings(m, (w / 2 - 2, Y1 + 1.2), (-w / 2 + 2, Y1 + 1.2), -0.5, 10.5, 1, fw=0.62, fh=0.98, col=SHADE, arch=True)
        for i in range(-6, 7):
            if abs(i) > 1:
                m.cylinder((i * 4.1, Y1 + 0.9, -0.5), 0.55, 9.5, n, cap_top=False, col=mix(g, WHITE, 0.4), smooth=False)
        cone(m, 0, (y0 + y1) / 2 + 4, 0, 4.4, 3.4, 4, (0.3, 0.36, 0.38), math.pi / 4)
        for a, d in zip(p, p[1:] + p[:1]):
            if math.dist(a, d) > 10:
                openings(m, a, d, 1, 9.5, max(1, round(math.dist(a, d) / 5)), fw=0.3, fh=0.8, col=mix(g, SHADE, 0.45), wall=g if lod else None)
    if meta:
        meta.clear(rect(X0 - 4, X1 + 4, Y0 - 4, Y1 + 26))
        for a0, a1, b0, b1 in ((X0, x0, Y0, Y1), (x1, X1, Y0, Y1), (x0, x1, Y0, y0), (x0, x1, y1, Y1)):
            meta.box((a0, b0, -5), (a1, b1, H + 1), 'Legion of Honor')
    return b


# ------------------------------------------------------------------------------------------------ stadiums
def bowl(m, a0, a1, prof, n, plan=lambda a, r: (r * math.sin(a), r * math.cos(a)), ends=True):
    """Sweeps a profile of (radius, z, colour of the strip to the next point) between two azimuths (degrees, clockwise)."""
    A = [(a0 + (a1 - a0) * k / n) * DEG for k in range(n + 1)]
    for p, q in zip(A[:-1], A[1:]):
        for (r0, z0, c), (r1, z1, _) in zip(prof[:-1], prof[1:]):
            if c is not None:
                m.quad((*plan(p, r0), z0), (*plan(q, r0), z0), (*plan(q, r1), z1), (*plan(p, r1), z1), col=c)
    if ends and a1 - a0 < 359:
        for a, flip in ((A[0], False), (A[-1], True)):
            pts = [(*plan(a, r), z) for r, z, _ in prof]
            c = np.mean(pts, axis=0)
            out = (math.cos(a), -math.sin(a), 0) if flip else (-math.cos(a), math.sin(a), 0)
            for p, q in zip(pts, pts[1:] + pts[:1]):
                m.tri_facing(tuple(c), p, q, out, col=CONC)


def coliseum(lod):
    b, m, meta = start('oakland_coliseum', 'Oakland Coliseum', lod)
    n = (40, 24, 14)[lod]
    seat, conc = SEAT, CONC
    # azimuths and radii of the decks: OpenStreetMap; the ballpark's centre is the origin, z = height above the bay
    if lod < 2:
        bowl(m, 118, 349, [(67.5, -4.6, seat), (92, 4.6, conc), (95, 4.6, None)], n)
        bowl(m, 111, 354, [(90, 5.5, seat), (102, 11, conc), (107, 11, conc), (107, 5, None)], n)
    bowl(m, 111, 358, [(93.5, 12.2, seat), (114, 23.5, conc), (117.5, 23.5, conc), (117.5, 2, conc), (106, 2, SHADE), (106, 11.6, conc), (93.5, 11, conc), (93.5, 12.2, None)], n)
    k = max(6, n // 3)                                                       # Mount Davis, the tall east stand
    bowl(m, 6, 104, [(72, -4, seat), (88, 4, conc), (90, 8, GLASS), (90, 12, conc), (90, 12.1, seat), (99, 17, GLASS), (99, 21, conc), (99, 21.1, seat), (117, 38, conc), (119, 38, conc), (119, 2, None)], k)
    if lod == 0:
        for i in range(48):                                                  # ribs of the outer frame
            a = (113 + 243 * i / 47) * DEG
            s, c = math.sin(a), math.cos(a)
            m.beam((118.6 * s, 118.6 * c, 1.5), (118.6 * s, 118.6 * c, 23.5), 0.9, 1.4, up=(s, c, 0), caps=False, col=mix(conc, WHITE, 0.15))
    if lod < 2:                                                              # Mount Davis from behind: open floors and stair towers
        for i in range(k):
            p, q = ((6 + 98 * (i + f) / k) * DEG for f in (0.08, 0.92))
            for z in (7, 13, 19, 25):
                m.quad(*[(119.2 * math.sin(t), 119.2 * math.cos(t), h) for t, h in ((q, z), (p, z), (p, z + 3.4), (q, z + 3.4))], col=SHADE)
            if i % 4 == 2:
                t = (6 + 98 * i / k) * DEG
                m.beam((121 * math.sin(t), 121 * math.cos(t), 1), (121 * math.sin(t), 121 * math.cos(t), 36), 6, 5, up=(math.sin(t), math.cos(t), 0), col=CONC)
    if lod < 2:
        for a, z in ((135, 23.5), (185, 23.5), (232, 23.5), (280, 23.5), (330, 23.5)):         # light racks
            s, c = math.sin(a * DEG), math.cos(a * DEG)
            for o in (-7, 7):
                m.beam((116 * s + o * c, 116 * c - o * s, z), (116 * s + o * c, 116 * c - o * s, z + 13), 0.7, 0.7, up=(s, c, 0), col=SHADE)
            m.beam((116 * s - 10 * c, 116 * c + 10 * s, z + 12), (116 * s + 10 * c, 116 * c - 10 * s, z + 12), 0.8, 4, col=mix(SHADE, WHITE, 0.5))
        for a in (12, 98):                                                   # scoreboards: 145 x 36 ft
            s, c = math.sin(a * DEG), math.cos(a * DEG)
            m.beam((108 * s - 22 * c, 108 * c + 22 * s, 31), (108 * s + 22 * c, 108 * c - 22 * s, 31), 1.5, 11, col=DARK)
    if meta:
        meta.clear(ngon(0, 0, 121, 24))
        for lo, hi, r0, r1, z0, z1 in ((111, 358, 94, 118, -2, 21), (118, 349, 82, 95, -6, 3), (6, 104, 98, 119, -2, 34), (6, 104, 80, 98, -6, 12)):
            k = round((hi - lo) / 15)
            for i in range(k):
                a = (lo + (hi - lo) * (i + 0.5) / k) * DEG
                r, w = (r0 + r1) / 2, r1 * math.tan((hi - lo) / k / 2 * DEG)
                meta.obox((r * math.sin(a), r * math.cos(a), (z0 + z1) / 2), (math.sin(a), math.cos(a)), w, (r1 - r0) / 2, (z1 - z0) / 2, 'Oakland Coliseum')
    return b


def memorial(lod):
    """California Memorial Stadium: an oval bowl whose east side lies in the hill; z = height above the field."""
    b, m, meta = start('memorial_stadium', 'California Memorial Stadyumu', lod)
    A = S['memorial']
    out = ccw([(x, -z) for x, z in A['pts']])
    n = (56, 32, 18)[lod]
    a = A['axis'] * DEG
    u, v = (math.sin(a), math.cos(a)), (math.cos(a), -math.sin(a))
    L, W = 66, 38                                                           # half the field with its margin

    def rim(t):
        d = (math.cos(t), math.sin(t))
        best = 0
        for p, q in zip(out, out[1:] + out[:1]):
            e = (q[0] - p[0], q[1] - p[1])
            det = e[0] * d[1] - e[1] * d[0]
            if abs(det) > 1e-9:
                r, w = (e[0] * p[1] - e[1] * p[0]) / det, (d[0] * p[1] - d[1] * p[0]) / det
                if r > 0 and -1e-6 <= w <= 1 + 1e-6:
                    best = max(best, r)
        return d[0] * best, d[1] * best

    def field(t):                                                            # rounded rectangle
        d = (math.cos(t), math.sin(t))
        y, x = d[0] * u[0] + d[1] * u[1], d[0] * v[0] + d[1] * v[1]
        r = ((abs(x) / W) ** 4 + (abs(y) / L) ** 4) ** -0.25
        return d[0] * r, d[1] * r
    T = [2 * math.pi * k / n for k in range(n)]
    F, R = [field(t) for t in T], [rim(t) for t in T]
    at = lambda f: [(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) for p, q in zip(F, R)]
    seat, aisle = (0.33, 0.33, 0.32), (0.05, 0.075, 0.16)
    east = [4.2 * max(0, math.cos(t - 0.75)) ** 0.5 for t in T]             # over the hillside that carries the north-east stand
    tower(m, [at(0), at(0.02)], [-1.5, 1.6], CONC, False)
    for (f0, z0), (f1, z1), c in (((0.02, 1.6), (0.5, 9.6), seat), ((0.5, 9.6), (0.53, 10.2), aisle), ((0.53, 10.2), (0.95, 20.6), seat), ((0.95, 20.6), (1, 20.8), CONC)):
        p, q = at(f0), at(f1)
        for i in range(n):
            j = (i + 1) % n
            h = [z + east[k] * min(1, f / 0.3) for k, z, f in ((i, z1, f1), (j, z1, f1), (j, z0, f0), (i, z0, f0))]
            m.quad((*q[i], h[0]), (*q[j], h[1]), (*p[j], h[2]), (*p[i], h[3]), col=c)
    for i in range(n):
        j = (i + 1) % n
        m.quad((*R[i], -6), (*R[j], -6), (*R[j], 21.8 + east[j]), (*R[i], 21.8 + east[i]), col=PALE)
        m.quad((*R[j], 20 + east[j]), (*R[i], 20 + east[i]), (*R[i], 21.8 + east[i]), (*R[j], 21.8 + east[j]), col=PALE)
    if lod < 2:
        for i in range(n):
            j = (i + 1) % n
            if R[i][0] < 40:                                                 # the arches of the free-standing west wall
                openings(m, R[i], R[j], 1, 19, max(1, round(math.dist(R[i], R[j]) / 6)), 2, fw=0.5, fh=0.7, col=SHADE, arch=lod == 0, e=0.15)
        c = (-v[0], -v[1]) if v[0] > 0 else v                                # press box over the west side
        p = p0 = min(R, key=lambda q: q[0] * -c[0] + q[1] * -c[1])
        m.beam((p[0] * 0.95 - u[0] * 50, p[1] * 0.95 - u[1] * 50, 30), (p[0] * 0.95 + u[0] * 50, p[1] * 0.95 + u[1] * 50, 30), 9, 7, col=PALE)
        m.beam((p[0] * 0.9 - u[0] * 49, p[1] * 0.9 - u[1] * 49, 30), (p[0] * 0.9 + u[0] * 49, p[1] * 0.9 + u[1] * 49, 30), 1, 3.4, col=GLASS)
        for f in (-44, -15, 15, 44):
            m.box((p[0] * 0.95 + u[0] * f - 1, p[1] * 0.95 + u[1] * f - 1, 18), (p[0] * 0.95 + u[0] * f + 1, p[1] * 0.95 + u[1] * f + 1, 27), faces='xXyY', col=CONC)
    if meta:
        meta.clear(scaled(out, 1.02))
        k = 20
        P, Q = [field(2 * math.pi * (i + 0.5) / k) for i in range(k)], [rim(2 * math.pi * (i + 0.5) / k) for i in range(k)]
        for p, q in zip(P, Q):
            L0 = math.dist(p, q)
            d = ((q[0] - p[0]) / L0, (q[1] - p[1]) / L0)
            for f0, f1, z in ((0.1, 0.55, 5.5), (0.55, 1, 16)):
                c = [p[i] + (q[i] - p[i]) * (f0 + f1) / 2 for i in (0, 1)]
                meta.obox((*c, (z - 6) / 2), d, math.hypot(*c) * math.tan(math.pi / k) + 1, L0 * (f1 - f0) / 2, (z + 6) / 2, 'Memorial Stadyumu')
        if lod < 2:                                                          # the press box
            meta.obox((p0[0] * 0.95, p0[1] * 0.95, 30), v, 50, 4.5, 3.5, 'Memorial Stadyumu')
    return b


def arena(lod):
    """A glass drum behind 32 crossed concrete struts that carry the roof ring."""
    b, m, meta = start('oakland_arena', 'Oakland Arena', lod)
    n, R, H = (64, 32, 24)[lod], 63.5, 31.0
    m.cylinder((0, 0, -5), R - 3, H + 4, n, cap_top=False, col=(0.05, 0.065, 0.075), smooth=False)
    m.cylinder((0, 0, -5), R + 1.5, 7.5, n, cap_top=False, col=CONC, smooth=False)
    ring = lambda r: ngon(0, 0, r, n)
    tower(m, [ring(R + 1), ring(R + 1.8)], [H - 3.4, H], WHITE, False)
    for r0, r1, z0, z1, c in ((R - 3, R + 1, H - 3.4, H - 3.4, CONC), (R + 1.8, R - 2, H, H, WHITE), (R - 2, 32, H, H - 1.8, (0.5, 0.5, 0.48)), (32, 14, H - 1.8, H - 2.4, (0.5, 0.5, 0.48))):
        p, q = ring(r0), ring(r1)
        for i in range(n):
            j = (i + 1) % n
            a, d, e, f = (*p[i], z0), (*p[j], z0), (*q[j], z1), (*q[i], z1)
            m.quad_facing(a, d, e, f, (0, 0, -1) if r1 > r0 else (0, 0, 1), col=c)
    m.prism(ngon(0, 0, 14, 12), H - 6, H + 2.6, col=(0.42, 0.42, 0.41))
    if lod < 2:
        k = 32
        for i in range(k):
            a, c = 2 * math.pi * i / k, 2 * math.pi * (i + 1) / k
            for p, q in ((a, c), (c, a)):
                m.beam(((R + 0.4) * math.cos(p), (R + 0.4) * math.sin(p), 2), ((R + 0.4) * math.cos(q), (R + 0.4) * math.sin(q), H - 3.2), 1.5, 1.1, up=(math.cos(p), math.sin(p), 0), caps=False, col=PALE)
    if meta:
        for t in range(3):
            meta.obox((0, 0, H / 2 - 3), (math.sin(t * math.pi / 6), math.cos(t * math.pi / 6)), R * 0.9, R * 0.9, H / 2 + 2, 'Oakland Arena')
    return b


def cow_palace(lod):
    b, m, meta = start('cow_palace', 'Cow Palace', lod)
    wall, roof = (0.6, 0.57, 0.5), (0.4, 0.4, 0.39)
    p = local('cow_palace', S['cow_palace']['axis'])
    m.prism(p, -6, 9, col=roof)
    for a, c in zip(p, p[1:] + p[:1]):
        L = math.dist(a, c)
        if L > 8:
            openings(m, a, c, -5.9, 8.6, 1, fw=1, fh=1, col=wall, e=0.05)
            openings(m, a, c, 2, 7.5, max(1, round(L / 6)), fw=0.5, fh=0.5, wall=wall if lod else None, e=0.12) if lod < 2 else None
    h = S['cow_palace']['axis'] * DEG                                       # the long exhibition hall beside it (from the aerial image)
    q = ccw([(x * math.cos(h) + z * math.sin(h), x * math.sin(h) - z * math.cos(h)) for x, z in ((107, -56), (183, -34), (134, 137), (58, 115))])
    e0, e1, f0, f1 = (f(v[i] for v in q) for i, f in ((0, min), (0, max), (1, min), (1, max)))
    gable(m, e0, e1, f0, f1, -6, 9, 12.5, wall, roof)
    n, W, L0, L1 = (14, 9, 6)[lod], 52, -58, 58                              # the arched hall
    arc = [(-W + 2 * W * k / n, 9 + 15 * (1 - (2 * k / n - 1) ** 2)) for k in range(n + 1)]
    for (x0, z0), (x1, z1) in zip(arc[:-1], arc[1:]):
        m.quad((x0, L0, z0), (x1, L0, z1), (x1, L1, z1), (x0, L1, z0), col=roof)
        for y, o in ((L0, -1), (L1, 1)):
            m.quad_facing((x0, y, 8), (x1, y, 8), (x1, y, z1), (x0, y, z0), (0, o, 0), col=wall)
    if meta:
        meta.box((-70, -88, -6), (70, 88, 9), 'Cow Palace')
        meta.box((-40, L0, 9), (40, L1, 20), 'Cow Palace')
        meta.box((e0, f0, -6), (e1, f1, 11), 'Cow Palace')
    return b


# ------------------------------------------------------------------------------------------------ Berkeley and Oakland
def sather(lod):
    b, m, meta = start('sather_tower', 'Sather Kulesi (Campanile)', lod)
    g, w = (0.6, 0.59, 0.55), 5.2
    m.prism(rect(-w - 1.4, w + 1.4, -w - 1.4, w + 1.4), -4, 4.5, col=g)
    tower(m, [rect(-k, k, -k, k) for k in (w, w * 0.93)], [4.5, 57], g, False)
    k = w * 0.98
    m.prism(rect(-k - 0.5, k + 0.5, -k - 0.5, k + 0.5), 57, 58.6, bottom=True, col=mix(g, WHITE, 0.5))
    m.prism(rect(-k, k, -k, k), 58.6, 70.5, col=g)
    m.prism(rect(-k - 0.7, k + 0.7, -k - 0.7, k + 0.7), 70.5, 72.2, bottom=True, col=mix(g, WHITE, 0.5))
    m.prism(rect(-3.7, 3.7, -3.7, 3.7), 72.2, 75, col=g)
    tower(m, [rect(-q, q, -q, q) for q in (3.7, 0.55)], [75, 90.2], mix(g, WHITE, 0.35))
    m.prism(ngon(0, 0, 0.6, 6), 90.2, 92, col=(0.3, 0.32, 0.3))
    cone(m, 0, 0, 92, 0.6, 1.6, 6, (0.3, 0.32, 0.3))
    if lod < 2:
        for i in (-1, 1):
            for j in (-1, 1):
                m.prism(rect(i * 4.4 - 0.7, i * 4.4 + 0.7, j * 4.4 - 0.7, j * 4.4 + 0.7), 72.2, 75.5, col=g)
                cone(m, i * 4.4, j * 4.4, 75.5, 0.95, 6.5, 4, g, math.pi / 4)
        r = rect(-k, k, -k, k)
        sides(m, r, 60, 70, 3.5, 1, 0, g, fw=0.56, fh=0.86, col=DARK, arch=True, e=0.12)
        for a, c in zip(r, r[1:] + r[:1]):
            openings(m, a, c, 6, 50, 3, 1, fw=0.13, fh=1, col=GLASS, e=0.14)                # the slit windows
            openings(m, a, c, 50.4, 56, 1, 1, fw=0.46, fh=0.84, col=WHITE, e=0.35)           # clock faces
            openings(m, a, c, 51.2, 55.2, 1, 1, fw=0.05, fh=0.7, col=DARK, e=0.4)
    if meta:
        meta.box((-w, -w, -4), (w, w, 73), 'Sather Kulesi')
        meta.capsule((0, 0, 73), (0, 0, 91), 1.7, 'Sather Kulesi')
        meta.light((0, 0, 94.2), size=3.0, period=2.0)
    return b


def city_hall(lod):
    b, m, meta = start('oakland_city_hall', 'Oakland Belediye Binası', lod)
    g, t = (0.6, 0.585, 0.54), (0.7, 0.68, 0.62)
    p = local('oakland_city_hall', S['oakland_city_hall']['axis'])
    m.prism(p, -2, 17, col=g)
    sides(m, p, 1, 16, 5, 3, lod, g, 6, fw=0.45, fh=0.62)
    q = rect(-11.5, 11.5, -19, 19)                                            # ten office floors
    m.prism(q, 17, 58, top=False, col=g)                                     # (the cornice is the roof: two in one plane flicker)
    sides(m, q, 18, 55, 3.4, 10, lod, g, fw=0.5, fh=0.6)
    m.prism(rect(-12.4, 12.4, -19.9, 19.9), 56.2, 58, bottom=True, col=t)
    m.prism(rect(-7.6, 7.6, -7.6, 7.6), 58, 66, col=g)
    m.prism(rect(-5.6, 5.6, -5.6, 5.6), 66, 78, col=t)                        # clock tower
    if lod < 2:
        r = rect(-5.6, 5.6, -5.6, 5.6)
        for a, c in zip(r, r[1:] + r[:1]):
            openings(m, a, c, 72.2, 77, 1, fw=0.4, fh=0.92, col=WHITE, e=0.2)
            openings(m, a, c, 66.5, 71.5, 3, fw=0.4, fh=0.8, col=DARK)
        m.prism(rect(-6.2, 6.2, -6.2, 6.2), 77.4, 78.4, bottom=True, col=t)
    n = (12, 8, 6)[lod]
    m.prism(ngon(0, 0, 4.4, n), 78, 85, col=t)
    sides(m, ngon(0, 0, 4.4, n), 79, 84.4, 2.2, 1, lod, t, 1.5, fw=0.5, fh=0.85, col=DARK)
    dome(m, 0, 0, 85, 4.6, 4.6, n, t, 3)
    m.prism(ngon(0, 0, 1.4, 6), 89, 93.5, col=t)
    cone(m, 0, 0, 93.5, 1.6, 4, 6, (0.45, 0.36, 0.2))
    if meta:
        meta.box((-24, -28, -2), (24, 28, 17), 'Oakland Belediye Binası')
        meta.box((-12, -19.5, 17), (12, 19.5, 58), 'Oakland Belediye Binası')
        meta.box((-5.6, -5.6, 58), (5.6, 5.6, 88), 'Oakland Belediye Binası')
        meta.capsule((0, 0, 88), (0, 0, 97), 1.2, 'Oakland Belediye Binası')
    return b


def tribune(lod):
    b, m, meta = start('tribune_tower', 'Tribune Kulesi', lod)
    brick, stone, cu = (0.42, 0.28, 0.18), (0.56, 0.5, 0.38), (0.17, 0.33, 0.26)
    low = rect(-14, 14, -15.6, 15.6)
    m.prism(low, -2, 27, col=brick)
    sides(m, low, 1, 26, 3.6, 6, lod, brick, fw=0.5, fh=0.6)
    m.prism(rect(-14.5, 14.5, -16.1, 16.1), 26, 27.4, bottom=True, col=stone)
    q = rect(-9, 9, -11.5, 6.5)
    c = (0, -2.5)
    m.prism(q, 27, 68, col=brick)
    sides(m, q, 28, 66, 3, 11, lod, brick, fw=0.48, fh=0.6)
    m.prism(rect(-9.6, 9.6, -12.1, 7.1), 66.6, 68.6, bottom=True, col=stone)
    at = lambda k: [(c[0] + x * k, c[1] + y * k) for x, y in rect(-1, 1, -1, 1)]
    tower(m, [at(8.8), at(7.2)], [68.6, 80], cu, False)                       # mansard with the clock and the sign
    m.prism(at(6.4), 80, 85, col=stone)
    tower(m, [at(6.6), at(2.2)], [85, 90], cu)
    m.beam((0, -2.5, 90), (0, -2.5, 93), 0.3, 0.3, up=(0, 1, 0), col=WHITE)
    if lod < 2:
        for a, d in zip(at(8.3), at(8.3)[1:] + at(8.3)[:1]):
            openings(m, a, d, 71, 77.5, 1, fw=0.36, fh=0.92, col=WHITE, e=0.35)
        sides(m, at(6.4), 80.6, 84.6, 2.6, 1, lod, stone, fw=0.5, fh=0.8, col=DARK)
    if meta:
        meta.box((-14, -15.6, -2), (14, 15.6, 27), 'Tribune Kulesi')
        meta.box((-9, -11.5, 27), (9, 6.5, 80), 'Tribune Kulesi')
        meta.box((-5, -7.5, 80), (5, 2.5, 90), 'Tribune Kulesi')
        meta.capsule((0, -2.5, 90), (0, -2.5, 93), 0.3, 'Tribune Kulesi')
    return b


def christ_light(lod):
    """Two curved glass shells leaning together: a pointed window where they part at each end, an open notch above it."""
    b, m, meta = start('christ_the_light', 'Işık Katedrali (Christ the Light)', lod)
    n = (10, 6, 4)[lod]
    glass, pale = (0.24, 0.4, 0.42), (0.6, 0.68, 0.66)

    def arc(t):
        """Right shell in plan at height t (0..1), back to front."""
        hw, hl = 17.5 - 7.4 * t, 29 - 5.5 * t
        r = (hl * hl + hw * hw) / 2 / hw
        gap = 0.17 * (1 - (t / 0.8) ** 2) if t < 0.8 else 1.3 * (t - 0.8)
        a = math.asin(min(1, hl / r) * (1 - gap))
        return [(r * math.cos(u) - r + hw, r * math.sin(u)) for u in np.linspace(-a, a, n + 1)]
    m.prism(ccw([(21.5 * math.cos(u), 33 * math.sin(u)) for u in np.linspace(0, 2 * math.pi, 4 * n + 1)[:-1]]), -3, 3.6, col=CONC)
    T = [*np.linspace(0, 0.8, (9, 5, 3)[lod]), *np.linspace(0.8, 1, (3, 2, 2)[lod])[1:]]
    Z = lambda t: 3.6 + 34.9 * t                                             # glass to 38.5, the ribs to 41.4
    for t0, t1 in zip(T, T[1:]):
        for s in (1, -1):                                                    # the left shell is the right one turned about z
            A, B = ([(s * x, s * y) for x, y in arc(t)] for t in (t0, t1))
            for i in range(n):
                q = ((*A[i], Z(t0)), (*A[i + 1], Z(t0)), (*B[i + 1], Z(t1)), (*B[i], Z(t1)))
                m.quad(*q, col=glass)
                if t0 > 0.79:
                    m.quad(*q[::-1], col=pale)
                if lod == 0:                                                 # mullions
                    o = lambda p, z, d=0.12: (p[0] + s * d, p[1], z)
                    u = (A[i + 1][0] - A[i][0], A[i + 1][1] - A[i][1])
                    k = 0.28 / math.hypot(*u)
                    m.quad(o(A[i], Z(t0)), o((A[i][0] + u[0] * k, A[i][1] + u[1] * k), Z(t0)), o((B[i][0] + u[0] * k, B[i][1] + u[1] * k), Z(t1)), o(B[i], Z(t1)), col=pale)
                    dz = 0.3
                    m.quad(o(A[i], Z(t0)), o(A[i + 1], Z(t0)), o(A[i + 1], Z(t0) + dz), o(A[i], Z(t0) + dz), col=pale)
            if t0 < 0.79:                                                    # the pointed window
                a, c = A[-1], B[-1]
                m.quad((a[0], a[1], Z(t0)), (-a[0], a[1], Z(t0)), (-c[0], c[1], Z(t1)), (c[0], c[1], Z(t1)), col=mix(glass, pale, 0.35))
            if lod < 2:                                                      # light edges of the shells
                for e in (0, -1):
                    a, c = np.array((*A[e], Z(t0))), np.array((*B[e], Z(t1)))
                    y = 0.35 if a[1] > 0 else -0.35
                    x = 0.35 if a[0] > 0 else -0.35
                    m.quad_facing(a + (0, y, 0), a + (x, y, 0), c + (x, y, 0), c + (0, y, 0), (0, y, 0), col=WHITE)
    m.polygon([(*p, Z(0.8)) for p in arc(0.8)[:-1] + [(-x, -y) for x, y in arc(0.8)[:-1]]], col=(0.4, 0.47, 0.49))
    if lod == 0:                                                             # the shells' ribs end free above the glass
        for s in (1, -1):
            for x, y in arc(1)[1:-1]:
                m.box((s * x - 0.09, s * y - 0.09, 38), (s * x + 0.09, s * y + 0.09, 41.4), col=WHITE)
    if meta:
        meta.box((-16, -27, -3), (16, 27, 14), 'Işık Katedrali')
        meta.box((-12, -22, 14), (12, 22, 41), 'Işık Katedrali')
    return b


def temple(lod):
    b, m, meta = start('oakland_temple', 'Oakland Kaliforniya Tapınağı', lod)
    g, blue = (0.74, 0.73, 0.69), (0.12, 0.24, 0.34)
    m.prism(rect(-28, 28, -16, 16), -3, 11, col=g)                            # +Y: the short way, to the bay
    m.prism(rect(-15, 15, -12.5, 12.5), 11, 19, col=g)
    m.prism(rect(-8, 8, -8, 8), 19, 24, col=g)
    for x, y, r, z0, h in ((0, 0, 4.6, 24, 28), (-11.8, -9.4, 2.6, 19, 14), (11.8, -9.4, 2.6, 19, 14), (-11.8, 9.4, 2.6, 19, 14), (11.8, 9.4, 2.6, 19, 14)):
        r0 = ngon(x, y, r, 8, math.pi / 8)
        tower(m, [r0, scaled(r0, 0.8, (x, y)), scaled(r0, 0.42, (x, y)), scaled(r0, 0.06, (x, y))], [z0, z0 + h * 0.3, z0 + h * 0.62, z0 + h], g if lod else blue)
        if lod == 0:                                                         # gilded ribs with blue glass between them
            for i in range(8):
                for (s0, u0), (s1, u1) in (((1, 0), (0.8, 0.3)), ((0.8, 0.3), (0.42, 0.62)), ((0.42, 0.62), (0.06, 1))):
                    p = lambda s, u: (x + (r0[i][0] - x) * s * 1.02, y + (r0[i][1] - y) * s * 1.02, z0 + h * u)
                    m.beam(p(s0, u0), p(s1, u1), 0.55 * r / 4.6 + 0.2, 0.3, caps=False, col=GOLD if u0 > 0.5 else g)
    if lod < 2:
        for y, s in ((16, 1), (-16, -1)):
            m.box((-6, y - 0.3, 0), (6, y + 0.3, 10.4), col=mix(g, GOLD, 0.25))
            openings(m, (28 * s, y), (7 * s, y), 1, 10, 5, fw=0.25, fh=0.8, col=SHADE, wall=g if lod else None)
            openings(m, (-7 * s, y), (-28 * s, y), 1, 10, 5, fw=0.25, fh=0.8, col=SHADE, wall=g if lod else None)
    if meta:
        meta.box((-28, -16, -3), (28, 16, 11), 'Oakland Tapınağı')
        meta.box((-15, -12.5, 11), (15, 12.5, 22), 'Oakland Tapınağı')
        meta.box((-3.4, -3.4, 22), (3.4, 3.4, 40), 'Oakland Tapınağı')
        meta.capsule((0, 0, 40), (0, 0, 52), 1.0, 'Oakland Tapınağı')
    return b


def claremont(lod):
    """The white timber hotel: long wings with steep roofs and dormers, the tall tower over the middle."""
    b, m, meta = start('claremont', 'Claremont Oteli', lod)
    h = S['claremont']['axis']
    wall, roof = (0.76, 0.755, 0.73), (0.2, 0.17, 0.155)
    p = local('claremont', h)
    m.prism(p, -13, 6, col=mix(wall, roof, 0.35))
    sides(m, p, -4, 5, 4, 3, lod, wall, 6, fw=0.45, fh=0.55)
    wings = [(-16, 10, -40, 34, 17, 26), (-24, 2, 26, 60, 15, 23), (-8, 14, -74, -34, 15, 23), (-27, 21, -10, 8, 17, 27)]
    for i, (x0, x1, y0, y1, e, r) in enumerate(wings):
        along = 'x' if i == 3 else 'y'
        gable(m, x0, x1, y0, y1, 0, e, r, wall, roof, along)
        sides(m, rect(x0, x1, y0, y1), 5, e - 0.5, 3.6, 4, lod, wall, fw=0.45, fh=0.55)
        if lod == 0:
            L, c = (y1 - y0, (x0 + x1) / 2) if along == 'y' else (x1 - x0, (y0 + y1) / 2)
            hw = (x1 - x0) / 2 if along == 'y' else (y1 - y0) / 2
            for k in range(int(L // 8)):
                s = -L / 2 + (k + 0.5) * L / int(L // 8)
                for d in (-1, 1):
                    q0, q1 = sorted((c + d * hw * 0.35, c + d * hw * 0.86))
                    if along == 'y':
                        gable(m, q0, q1, (y0 + y1) / 2 + s - 1.6, (y0 + y1) / 2 + s + 1.6, e, e + 3, e + 5, wall, roof, 'x')
                    else:
                        gable(m, (x0 + x1) / 2 + s - 1.6, (x0 + x1) / 2 + s + 1.6, q0, q1, e, e + 3, e + 5, wall, roof)
    c = (-3, -1)
    t = rect(c[0] - 6, c[0] + 6, c[1] - 6, c[1] + 6)
    m.prism(t, 0, 38, col=wall)
    sides(m, t, 26, 37.4, 3, 3, lod, wall, fw=0.45, fh=0.6)
    m.prism(rect(c[0] - 6.8, c[0] + 6.8, c[1] - 6.8, c[1] + 6.8), 37.6, 38.6, bottom=True, col=wall)
    tower(m, [rect(c[0] - k, c[0] + k, c[1] - k, c[1] + k) for k in (6.6, 3.2, 0.2)], [38.6, 43, 49], roof)
    if meta:
        for x0, x1, y0, y1, e, r in wings:
            meta.box((x0, y0, -13), (x1, y1, (e + r) / 2), 'Claremont Oteli')
        meta.box((c[0] - 6, c[1] - 6, 0), (c[0] + 6, c[1] + 6, 46), 'Claremont Oteli')
    return b


# ------------------------------------------------------------------------------------------------ Civic Center, SFMOMA, Fort Mason
CIVIC = (-4060.0, -17725.0)                                                  # origin of the four buildings around City Hall's square


def put(name, o, turn=0.0):
    """The mapped outline (counter-clockwise, +Y north) relative to a model origin, and the frame of its long side: at(x, y)
    turns a point of that frame (x across, y along the axis) into the model's."""
    A = S[name]
    x, y, h = A['c'][0] - o[0], -(A['c'][1] - o[1]), (A['axis'] + turn) * DEG
    s, c = math.sin(h), math.cos(h)
    return ccw([(p[0] + x, -p[1] + y) for p in A['pts']]), lambda u, v: (x + u * c + v * s, y - u * s + v * c)


def front(m, a, b, z0, z1, n, lod, wall, dark, k=0.34):
    """A colonnade in relief on the wall from a to b: dark bays between light columns."""
    if lod < 2:
        openings(m, a, b, z0, z1, n, 1, fw=1 - k, fh=1, col=dark, e=0.12, wall=wall if lod else None)


def civic(lod):
    """War Memorial Opera House and its twin the Veterans Building, Davies Symphony Hall, the Asian Art Museum."""
    b, m, meta = start('civic_center', 'Civic Center Sanat Binaları', lod)
    g, roof, dark = (0.6, 0.585, 0.54), (0.3, 0.315, 0.32), (0.1, 0.105, 0.11)
    for name, eave, ridge, fly in (('opera', 26, 31, 44), ('veterans', 26, 31, 0)):
        p, at = put(name, CIVIC)
        m.prism(p, -5, eave, top=False, col=g)
        n = len(p)
        c = at(0, 4)
        q = [(c[0] + (x - c[0]) * 0.86, c[1] + (y - c[1]) * 0.86) for x, y in p]
        tower(m, [p, q], [eave, ridge], roof)                                # the mansard
        if fly:
            f = [at(u, v) for u, v in ((-17, -33), (17, -33), (17, -10), (-17, -10))]
            m.prism(ccw(f), ridge - 6, fly, col=mix(g, roof, 0.3))
        for i in range(n):
            a, d = p[i], p[(i + 1) % n]
            L = math.dist(a, d)
            if L > 9 and lod < 2:
                k = max(1, round(L / 5.2))
                openings(m, a, d, 1.5, 9, k, 1, fw=0.46, fh=0.86, col=dark, arch=True, wall=g if lod else None)
                front(m, a, d, 11, 22, k, lod, g, dark, 0.5)
        if meta:
            meta.obox((*at(0, 2), eave / 2), (math.sin(S[name]['axis'] * DEG), math.cos(S[name]['axis'] * DEG)), 27, 44, eave / 2 + 3, 'Opera Binası' if fly else 'Gaziler Binası')
    p, at = put('davies', CIVIC)                                             # Davies: a round glass front under a drum
    m.prism(p, -5, 17, col=mix(CONC, g, 0.7))
    # (in the frame of its axis: the round front looks along +v, west-south-west in OSM's outline towards -u)
    c = at(-4, 2)
    for r, z0, z1, col in ((39, 17, 24, GLASS), (40.5, 24, 26, PALE), (36, 26, 33, mix(PALE, CONC, 0.3))):
        m.prism(ngon(*c, r, (64, 32, 16)[lod]), z0, z1, bottom=r > 40, col=col)
    k = (64, 32, 16)[lod]
    tower(m, [ngon(*c, r, k) for r in (36, 27, 12)], [33, 38, 40.5], (0.42, 0.44, 0.43))
    if lod < 2:
        sides(m, p, 1, 16, 5.5, 2, lod, mix(CONC, g, 0.7), least=9, fw=0.72, fh=0.74)
    if meta:
        meta.obox((*at(0, 0), 8), (math.sin(S['davies']['axis'] * DEG), math.cos(S['davies']['axis'] * DEG)), 40, 52, 12, 'Davies Senfoni Salonu')
        meta.obox((*c, 24), (0, 1), 28, 28, 16, 'Davies Senfoni Salonu')
    p, at = put('asian', CIVIC)                                              # the old main library
    m.prism(p, -5, 21, top=False, col=g)
    c = at(0, 0)
    q = [(c[0] + (x - c[0]) * 0.9, c[1] + (y - c[1]) * 0.9) for x, y in p]
    m.prism(p, 21, 23.5, bottom=False, col=mix(g, WHITE, 0.25))
    tower(m, [q, [(c[0] + (x - c[0]) * 0.74, c[1] + (y - c[1]) * 0.74) for x, y in p]], [23.5, 29], roof)
    for a, d in zip(p, p[1:] + p[:1]):
        if math.dist(a, d) > 11 and lod < 2:
            k = max(1, round(math.dist(a, d) / 5.6))
            front(m, a, d, 8.5, 19, k, lod, g, dark, 0.42)
            openings(m, a, d, 1.5, 6.5, k, 1, fw=0.36, fh=0.8, col=dark, wall=g if lod else None)
    if meta:
        meta.obox((*at(0, 0), 10), (math.sin(S['asian']['axis'] * DEG), math.cos(S['asian']['axis'] * DEG)), 27, 50, 15, 'Asya Sanatı Müzesi')
    return b


def sfmoma(lod):
    """Mario Botta's stepped brick front with its striped, sliced cylinder (1995), looking along +X (Third Street); behind it
    the white, rippled ten-storey extension by Snøhetta (2016). +Y = the long side's axis."""
    b, m, meta = start('sfmoma', 'SFMOMA', lod)
    p = local('sfmoma', S['sfmoma']['axis'])
    brick, white = (0.33, 0.15, 0.085), (0.7, 0.71, 0.71)
    m.prism(p, -5, 14, col=brick)
    m.box((-6, -41, 14), (45, 22, 20), faces='xXyYZ', col=brick)
    for x1, y0, y1, z in ((38, -36, 17, 26), (31, -31, 12, 33)):
        m.box((-6, y0, 20), (x1, y1, z), faces='xXyYZ', col=brick)
        for f in range(20, z, 2):
            if lod == 0:
                openings(m, (x1, y0), (x1, y1), f, f + 2, 1, fw=1, fh=0.12, col=mix(brick, DARK, 0.5), e=0.06)
    if lod < 2:
        openings(m, (46.05, -14), (46.05, -5), 0.5, 8, 3, fw=0.8, fh=0.95, col=DARK, e=0.1, wall=brick if lod else None)
    n = (28, 18, 10)[lod]                                                    # the cylinder, cut at a slant, black and white stripes
    c, P = (31, -9.5), ngon(31, -9.5, 9.5, n)
    zt = lambda q: 40.5 - (q[0] - c[0]) * 0.55
    rows = (13, 6, 1)[lod]
    for i in range(n):
        a, d = P[i], P[(i + 1) % n]
        for k in range(rows):
            z = lambda q, t: 20 + (zt(q) - 20) * t
            lo, hi = k / rows, (k + 1) / rows
            m.quad((*a, z(a, lo)), (*d, z(d, lo)), (*d, z(d, hi)), (*a, z(a, hi)), col=(0.42, 0.42, 0.41) if rows == 1 else (WHITE if k % 2 else (0.07, 0.07, 0.07)))
    m.polygon([(*q, zt(q)) for q in P], col=(0.12, 0.17, 0.19))
    # the extension: two long walls that swell and fold
    y = [-41 + 105 * i / 20 for i in range(21)] if lod == 0 else [-41 + 105 * i / 5 for i in range(6)] if lod == 1 else [-41, 64]
    zs = [0, 12, 22, 32, 42, 52, 60] if lod == 0 else [0, 22, 42, 60] if lod == 1 else [0, 60]
    swell = lambda t, z: 1.7 * math.sin(t * 0.13 + z * 0.05) - max(0, z - 20) * 0.05
    for side in (1, -1):
        x = lambda t, z: (-7 if side > 0 else -34.5 + (3.5 if t > 8 else 0)) + side * swell(t * side, z)
        for a, d in zip(y, y[1:]):
            for z0, z1 in zip(zs, zs[1:]):
                m.quad_facing((x(a, z0), a, z0), (x(d, z0), d, z0), (x(d, z1), d, z1), (x(a, z1), a, z1), (side, 0, 0), col=mix(white, CONC, 0.12 * (1 + math.sin(a * 0.4 + z0 * 0.21))))
                if lod < 2 and z0 in (22, 42):
                    m.quad_facing(*((x(q, w) + side * 0.3, q, w) for q, w in ((a + 0.8, z0 + 3), (d - 0.8, z0 + 3), (d - 0.8, z0 + 6), (a + 0.8, z0 + 6))), (side, 0, 0), col=GLASS)
        if side > 0:
            X = x
    for v, o in ((y[0], -1), (y[-1], 1)):
        for z0, z1 in zip(zs, zs[1:]):
            m.quad_facing((X(v, z0), v, z0), (x(v, z0), v, z0), (x(v, z1), v, z1), (X(v, z1), v, z1), (0, o, 0), col=white)
    for a, d in zip(y, y[1:]):
        m.quad_facing((X(a, 60), a, 60), (X(d, 60), d, 60), (x(d, 60), d, 60), (x(a, 60), a, 60), (0, 0, 1), col=mix(white, CONC, 0.4))
    if meta:
        meta.box((-6, -42, -3), (46, 23, 26), 'SFMOMA')
        meta.box((-38, -42, -3), (-5, 65, 60), 'SFMOMA')
        meta.box((21, -19, 20), (41, 0, 40), 'SFMOMA')
    return b


MASON = (-5105.0, -20800.0)


def fort_mason(lod):
    """Fort Mason Center: five cream army warehouses with red tile roofs (the three pier sheds are in the city tiles)."""
    b, m, meta = start('fort_mason', 'Fort Mason', lod)
    wall, tile = (0.63, 0.57, 0.45), (0.33, 0.115, 0.066)
    for k, (half, y0, y1, h) in dict(a=(8, -53, 63, 8), b=(11.2, -32, 31, 13), c=(11, -32, 32, 13), d=(11, -32, 32, 13), e=(10, -32, 32, 13)).items():
        _, at = put(f'mason_{k}', MASON)
        P = lambda u, v, z: (*at(u, v), z)
        w = [(-half, y0), (half, y0), (half, y1), (-half, y1)]
        for i in range(4):
            a, d = w[i], w[(i + 1) % 4]
            m.quad(P(*a, -4), P(*d, -4), P(*d, h), P(*a, h), col=wall)
            if lod < 2:
                openings(m, at(*a), at(*d), 0.6, h - 0.4, max(1, round(math.dist(a, d) / 4.4)), 3 if h > 10 else 2, fw=0.5, fh=0.55, wall=wall if lod else None)
        o, top, c = 0.9, h + half * 0.42, half * 0.55                        # hipped at the ends
        m.quad(P(half + o, y0 - o, h), P(half + o, y1 + o, h), P(0, y1 - c, top), P(0, y0 + c, top), col=tile)
        m.quad(P(-half - o, y1 + o, h), P(-half - o, y0 - o, h), P(0, y0 + c, top), P(0, y1 - c, top), col=tile)
        m.tri(P(-half - o, y0 - o, h), P(half + o, y0 - o, h), P(0, y0 + c, top), col=tile)
        m.tri(P(half + o, y1 + o, h), P(-half - o, y1 + o, h), P(0, y1 - c, top), col=tile)
        if meta:
            s = S[f'mason_{k}']['axis'] * DEG
            meta.obox((*at(0, (y0 + y1) / 2), h / 2), (math.sin(s), math.cos(s)), half, (y1 - y0) / 2, h / 2 + 3, 'Fort Mason')
    return b


# ------------------------------------------------------------------------------------------------ main
# ------------------------------------------------------------------------------------------------ Ghirardelli, Federal Building
STROKES = {'G': [[(1, .84), (.8, 1), (.2, 1), (0, .8), (0, .2), (.2, 0), (.8, 0), (1, .18), (1, .46), (.55, .46)]],
           'H': [[(0, 0), (0, 1)], [(1, 0), (1, 1)], [(0, .5), (1, .5)]], 'I': [[(.5, 0), (.5, 1)]],
           'R': [[(0, 0), (0, 1), (.75, 1), (1, .82), (1, .64), (.75, .48), (0, .48)], [(.5, .48), (1, 0)]],
           'A': [[(0, 0), (.5, 1), (1, 0)], [(.22, .34), (.78, .34)]], 'D': [[(0, 0), (0, 1), (.65, 1), (1, .7), (1, .3), (.65, 0), (0, 0)]],
           'E': [[(1, 1), (0, 1), (0, 0), (1, 0)], [(0, .5), (.75, .5)]], 'L': [[(0, 1), (0, 0), (1, 0)]]}
COCOA, CLOCK = (-4387.6, -20674.6), (-4307.2, -20679.5)


def ghirardelli(lod):
    """The roof sign towards the bay (origin: the Cocoa Building, +Y = the bay) and the clock tower."""
    lid = 'ghirardelli'
    b = Build(lid, 'Ghirardelli Meydanı', lod, {'paint': material(f'{lid}_paint', color=(1, 1, 1), rough=0.7),
                                                'lit': material(f'{lid}_lamp_emit', color=(1, 1, 1), rough=0.6, emissive=(1.0, 0.82, 0.55), emissive_strength=1.1)})
    m, lit, meta = b.mb['paint'], b.mb['lit'], b.meta
    word, h, y, z = 'GHIRARDELLI', 4.6, 10.5, 24.6
    wide = lambda c: 1.0 if c == 'I' else 2.7
    x = (sum(map(wide, word)) + 0.95 * (len(word) - 1)) / 2                  # read from the bay: left to right is east to west
    for z1 in (z - 0.5, z + h + 0.2):
        m.box((-x - 0.5, y - 0.45, z1), (x + 0.5, y - 0.25, z1 + 0.25), col=SHADE)
    for k in range((9, 5, 2)[lod]):
        q = -x + 2 * x * k / ((9, 5, 2)[lod] - 1)
        m.box((q - 0.12, y - 0.5, 21.5), (q + 0.12, y - 0.26, z + h), col=SHADE)
    for c in word:
        w = wide(c)
        for line in STROKES[c]:
            for a, e in zip(line, line[1:]):
                p, q = np.array((x - a[0] * w, z + a[1] * h)), np.array((x - e[0] * w, z + e[1] * h))
                u = (q - p) / np.linalg.norm(q - p) * 0.3
                v = np.array((-u[1], u[0]))
                r = [p - u - v, q + u - v, q + u + v, p - u + v]
                for d in (0.12, -0.12)[:2 if lod == 0 else 1]:
                    lit.quad_facing(*((t[0], y + d, t[1]) for t in r), (0, d, 0), col=(0.8, 0.77, 0.7))
        x -= w + 0.95
    # clock tower: brick with light bands, a steep roof with four turrets
    g = math.radians(80.4 - 90)
    dx, dz = CLOCK[0] - COCOA[0], CLOCK[1] - COCOA[1]
    cx, cy = dx * math.cos(g) + dz * math.sin(g), dx * math.sin(g) - dz * math.cos(g)
    brick, band, slate = (0.3, 0.115, 0.075), (0.66, 0.6, 0.5), (0.13, 0.16, 0.16)
    f = 3.55
    m.prism(rect(cx - f, cx + f, cy - f, cy + f), -4, 21.5, col=brick)
    for z0 in (9.5, 15.6, 21.2):
        m.prism(rect(cx - f - 0.3, cx + f + 0.3, cy - f - 0.3, cy + f + 0.3), z0, z0 + 0.6, col=band)
    if lod < 2:
        sides(m, rect(cx - f, cx + f, cy - f, cy + f), 3, 15.4, 3.4, 3, lod, brick, fw=0.4, fh=0.6)
        for ux, uy in ((0, 1), (1, 0), (0, -1), (-1, 0)):                    # clock faces
            c = [(cx + ux * (f + 0.12) - uy * 1.7 * math.cos(t), cy + uy * (f + 0.12) + ux * 1.7 * math.cos(t), 18.7 + 1.7 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)]
            for p, q in zip(c, c[1:]):
                lit.tri_facing((cx + ux * (f + 0.12), cy + uy * (f + 0.12), 18.7), p, q, (ux, uy, 0), col=(0.74, 0.72, 0.64))
        for sx in (-1, 1):
            for sy in (-1, 1):
                o = (cx + sx * f, cy + sy * f)
                m.prism(ngon(*o, 0.95, 6), 18, 23, col=brick)
                cone(m, *o, 23, 1.15, 3, 6, slate)
    e, t = f + 0.3, 1.5
    tower(m, [rect(cx - e, cx + e, cy - e, cy + e), rect(cx - t, cx + t, cy - t, cy + t)], [21.8, 27.5], slate)
    if meta:
        meta.box((-19.5, y - 0.6, 21), (19.5, y + 0.3, z + h), 'Ghirardelli Meydanı')
        meta.box((cx - f, cy - f, -4), (cx + f, cy + f, 26), 'Ghirardelli Meydanı')
    return b


def federal(lod):
    """The slab of the San Francisco Federal Building behind its steel screen: +X is the
    side to the plaza, the screen folds over the roof there; glass with upright fins on the other side. 71.3 m (234 ft)."""
    b, m, meta = start('federal_building', 'San Francisco Federal Binası', lod)
    steel, dim, dark, white = (0.47, 0.47, 0.455), (0.33, 0.335, 0.33), (0.1, 0.105, 0.11), (0.68, 0.68, 0.66)
    X, Y0, Y1, top = 15.0, -58.6, 57.2, 71.3
    m.quad((X, Y0, 14), (X, Y1, 14), (X, Y1, top - 1), (X, Y0, top - 1), col=steel)
    x = X - 3.5                                                              # the lobby floors stand back below the screen
    m.quad((x, Y0, -4), (x, Y1, -4), (x, Y1, 14), (x, Y0, 14), col=(0.1, 0.14, 0.15))
    m.quad((x, Y0, 14), (x, Y1, 14), (X, Y1, 14), (X, Y0, 14), col=dark)
    m.quad((-14.8, Y0, -4), (x, Y0, -4), (x, Y0, 14), (-14.8, Y0, 14), col=(0.3, 0.3, 0.29))
    m.quad((x, Y1, -4), (-14.8, Y1, -4), (-14.8, Y1, 14), (x, Y1, 14), col=(0.3, 0.3, 0.29))
    if lod == 0:
        for k in range(12):                                                  # its columns
            y = Y0 + 3 + k * 10
            m.box((X - 1, y - 0.5, -4), (X - 0.1, y + 0.5, 14), faces='xXyY', col=(0.36, 0.36, 0.345))
    m.quad((X, Y0, top - 1), (X, Y1, top - 1), (9, Y1, top + 4), (9, Y0, top + 4), col=steel)              # the fold
    m.quad((9, Y0, top + 4), (9, Y1, top + 4), (-14.8, Y1, top + 0.8), (-14.8, Y0, top + 0.8), col=dim)
    for y, s in ((Y0, -1), (Y1, 1)):
        m.quad_facing((X, y, 14), (-14.8, y, 14), (-14.8, y, top + 0.8), (X, y, top - 1), (0, s, 0), col=dim)
        m.tri_facing((X, y, top - 1), (-14.8, y, top + 0.8), (9, y, top + 4), (0, s, 0), col=dim)
    m.quad((-14.8, Y1, -4), (-14.8, Y0, -4), (-14.8, Y0, top + 0.8), (-14.8, Y1, top + 0.8), col=(0.16, 0.24, 0.255))
    at = lambda y0, y1, z0, z1, d, col: m.quad((X + d, y0, z0), (X + d, y1, z0), (X + d, y1, z1), (X + d, y0, z1), col=col)
    if lod < 2:
        at(-18, -3, 14, top - 1, 0.12, white)                                # the light strip and the three-floor sky garden
        at(-3, 11, 40, 51, 0.12, dark)
        for k in range(15 if lod == 0 else 7):
            z = 18 + k * (3.55 if lod == 0 else 7.1)
            for a, c in ((Y0 + 1, -18), (-3, Y1 - 1)) if not 38 < z < 52 else ((Y0 + 1, -18), (11, Y1 - 1)):
                at(a, c, z, z + (0.9 if lod == 0 else 1.4), 0.12, dim if k % 3 else dark)
    if lod == 0:
        for z in (24, 38, 52):
            m.box((X, -8, z), (X + 1.6, -4.4, z + 3.6), faces='XyYzZ', col=white)
        for k in range(29):
            y = Y0 + 2 + k * 4
            m.box((-16, y - 0.12, 12), (-14.8, y + 0.12, top - 1), faces='xyY', col=(0.42, 0.52, 0.52))
    if meta:
        meta.box((-14.8, Y0, -3), (X, Y1, top + 2), 'San Francisco Federal Binası')
    return b


def jobs():
    def at(key, front):
        """Export with the model's +Y along `front` (degrees) at the mapped centre."""
        return S[key]['c'], (front % 360) * DEG
    ax = lambda k: S[k]['axis']
    J = {}

    def add(lid, name, fn, key, front, foot=((0, 0),), dists=(1200, 5000), extra=None, origin=None):
        o, h = at(key, front) if origin is None else (origin, (front % 360) * DEG)
        J[lid] = lambda: export_landmark(lid, name, fn, o, h, foot, dists=dists, extra=extra)
    add('grace_cathedral', 'Grace Katedrali', grace, 'grace', ax('grace'), [(0, 40), (0, 0)])
    add('st_marys_cathedral', 'St. Mary Katedrali', stmary, 'stmary', ax('stmary'), [(0, 0)], (1500, 6000))
    add('st_ignatius', 'St. Ignatius Kilisesi', ignatius, 'ignatius', ax('ignatius'))
    add('sts_peter_paul', 'Aziz Petrus ve Pavlus Kilisesi', peter_paul, 'peter_paul', ax('peter_paul'), [(0, 22)])
    add('mission_dolores', 'Mission Dolores Bazilikası', dolores, 'dolores', ax('dolores'), dists=(900, 3500))
    add('conservatory', 'Çiçek Serası', conservatory, 'conservatory', ax('conservatory') + 90, dists=(900, 3500))
    add('dutch_windmill', 'Hollanda Yel Değirmeni', windmill('dutch_windmill', 'Hollanda Yel Değirmeni', 5.0, 3.0, 22.9, 8.9, 6.2, 31.1, (0.33, 0.34, 0.34)), 'dutch_mill', 275, dists=(900, 3500))
    add('murphy_windmill', 'Murphy Yel Değirmeni', windmill('murphy_windmill', 'Murphy Yel Değirmeni', 6.4, 3.6, 29, 10.6, 9, 34.7, (0.34, 0.16, 0.09)), 'murphy_mill', 275, dists=(900, 3500))
    add('academy_of_sciences', 'California Bilimler Akademisi', academy, 'academy', ax('academy') + 90)
    add('oakland_coliseum', 'Oakland Coliseum', coliseum, None, 0, dists=(1500, 6000), extra={'base': 'absolute'}, origin=(15261, -14833))
    add('oakland_arena', 'Oakland Arena', arena, 'oakland_arena', 0, [(0, 0)], (1500, 6000))
    add('cow_palace', 'Cow Palace', cow_palace, 'cow_palace', ax('cow_palace'))
    add('sather_tower', 'Sather Kulesi (Campanile)', sather, 'sather', S['sather']['axis'], dists=(1500, 7000))
    add('oakland_city_hall', 'Oakland Belediye Binası', city_hall, 'oakland_city_hall', ax('oakland_city_hall'), dists=(1500, 6000))
    add('tribune_tower', 'Tribune Kulesi', tribune, 'tribune', ax('tribune'), dists=(1500, 6000))
    add('christ_the_light', 'Işık Katedrali', christ_light, 'christ_the_light', ax('christ_the_light'))
    add('oakland_temple', 'Oakland Kaliforniya Tapınağı', temple, 'oakland_temple', ax('oakland_temple') + 90, dists=(1500, 6000))
    add('claremont', 'Claremont Oteli', claremont, 'claremont', ax('claremont'), dists=(1200, 5000))
    add('memorial_stadium', 'California Memorial Stadyumu', memorial, 'memorial', 0, dists=(1500, 6000))
    add('de_young', 'de Young Müzesi', deyoung, 'deyoung', 0)
    add('legion_of_honor', 'Legion of Honor Müzesi', legion, 'legion', ax('legion'))
    add('civic_center', 'Civic Center Sanat Binaları', civic, None, 0, [(-100, 43), (-110, -64), (-84, -151), (316, 145)], (1200, 4500), origin=CIVIC)
    add('sfmoma', 'SFMOMA', sfmoma, 'sfmoma', ax('sfmoma'), [(0, 0)], (1200, 4500))
    add('fort_mason', 'Fort Mason', fort_mason, None, 0, [(-73, -27), (80, 21), (0, 0)], (900, 3500), origin=MASON)
    add('ghirardelli', 'Ghirardelli Meydanı', ghirardelli, None, 80.4 - 90, [(0, 0), (80, 8)], (900, 3500), origin=COCOA)
    add('federal_building', 'San Francisco Federal Binası', federal, None, 44.8, [(0, 0)], (1200, 5000), origin=(-3416.3, -17782.8))
    return J


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    for lid, fn in jobs().items():
        if only is None or any(lid.startswith(o) for o in only):
            reset_scene()
            fn()
