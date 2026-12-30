"""The Bay Area's elevated freeways: decks with parapets, lane lines, columns, street lamps and moving traffic.

Lines, widths and heights: freeways.json (tools/geo/freeways_osm.py; the heights are estimated there, not surveyed). One
untextured, vertex-coloured model per district (one draw call). y = 0 is the sea.
Usage: Blender -b -P blender/landmarks/freeways.py -- [--only id,id]
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lmkit import HERE, material, reset_scene  # noqa: E402
from towers import Build, export_landmark  # noqa: E402

D = json.load(open(os.path.join(HERE, 'freeways.json')))['decks']
ROAD, CONC, UNDER, LINE = (0.145, 0.15, 0.158), (0.36, 0.355, 0.34), (0.2, 0.2, 0.19), (0.62, 0.62, 0.6)
CELL, MOST = 1500, 520           # metres; deck points per model
THICK, WALL, LAMPS, GLOW = 1.7, 0.85, 75, 0.05


def length(p):
    return sum(math.dist(a[:2], b[:2]) for a, b in zip(p, p[1:]))


def thin(p, step, bend=0.12):
    """Every point that a line of this step needs: ends, bends and a point per `step` metres."""
    if step <= 0 or len(p) < 3:
        return p
    out, run = [p[0]], 0
    for a, b, c in zip(p, p[1:], p[2:]):
        run += math.dist(a[:2], b[:2])
        o = out[-1]
        L, M = math.dist(o[:2], b[:2]) or 1, math.dist(b[:2], c[:2]) or 1
        turn = abs((b[0] - o[0]) * (c[1] - b[1]) - (b[1] - o[1]) * (c[0] - b[0])) / L / M
        if run >= step or turn > bend:
            out.append(b)
            run = 0
    return out + [p[-1]]


def edges(p, w):
    """Left and right edge at every point (Blender frame, relative to nothing yet): direction = mean of both sides."""
    out = []
    for i, q in enumerate(p):
        a, b = p[max(0, i - 1)], p[min(len(p) - 1, i + 1)]
        dx, dy = (q[4], -q[5]) if (q[4] or q[5]) else (b[0] - a[0], -(b[1] - a[1]))
        L = math.hypot(dx, dy) or 1
        out.append((-dy / L * w / 2, dx / L * w / 2))
    return out


def lamps(d):
    return not d['link'] and d['n'] >= 3


def columns(d, o):
    """(x, y, underside of the deck, ground, unit vector across) of every column, along the finest line."""
    p = thin(d['p'], 16, 0.05)
    E, out, run = edges(p, d['w']), [], 14.0
    for i in range(1, len(p)):
        run += math.dist(p[i - 1][:2], p[i][:2])
        if run < 32 or p[i][2] - p[i][3] < 3.4 or i == len(p) - 1:
            continue
        run = 0
        out.append((p[i][0] - o[0], -(p[i][1] - o[1]), p[i][2] - THICK, p[i][3], (E[i][0] / d['w'] * 2, E[i][1] / d['w'] * 2)))
    return out


def district(lid, decks, o):
    def build(lod):
        b = Build(lid, 'Otoyol', lod, {'paint': material(f'{lid}_paint', color=(1, 1, 1), rough=0.85),
                                           # the lanes under the lamps: the runtime scales "_lamp_emit" by night (0.02 by day)
                                           'lit': material(f'{lid}_lamp_emit', color=(1, 1, 1), rough=0.85, emissive=(1.0, 0.66, 0.34), emissive_strength=GLOW)})
        m, road, meta = b.mb['paint'], b.mb['lit'], b.meta
        for d in decks:
            p = thin(d['p'], (16, 40, 90)[lod], (0.05, 0.1, 0.16)[lod])
            E = edges(p, d['w'])
            at = lambda i, s, z: (p[i][0] - o[0] + E[i][0] * s, -(p[i][1] - o[1]) + E[i][1] * s, p[i][2] + z)
            for i in range(len(p) - 1):
                j = i + 1
                road.quad(at(i, -1, 0), at(j, -1, 0), at(j, 1, 0), at(i, 1, 0), col=ROAD)
                for s in (-1, 1):
                    q = (at(i, s, -THICK), at(j, s, -THICK), at(j, s, WALL), at(i, s, WALL))
                    m.quad(*(q if s < 0 else q[::-1]), col=CONC)
                    if lod == 0:
                        k = 1 - 0.6 / d['w']
                        q = (at(i, s * k, 0), at(j, s * k, 0), at(j, s * k, WALL), at(i, s * k, WALL))
                        m.quad(*(q[::-1] if s < 0 else q), col=CONC)
                        q = (at(i, s, WALL), at(j, s, WALL), at(j, s * k, WALL), at(i, s * k, WALL))
                        m.quad(*(q if s < 0 else q[::-1]), col=CONC)
                if lod < 2:
                    m.quad(at(i, 1, -THICK), at(j, 1, -THICK), at(j, -1, -THICK), at(i, -1, -THICK), col=UNDER)
                if lod == 0 and d['n'] > 1:
                    span = 3.6 * d['n'] / d['w']
                    for k in range(d['n'] + 1):
                        s, e = span * (2 * k / d['n'] - 1), 0.11 / d['w'] * 2
                        m.quad(at(i, s - e, 0.06), at(j, s - e, 0.06), at(j, s + e, 0.06), at(i, s + e, 0.06), col=LINE)
            # columns: the same places at every distance, far away every fifth, so that none jumps when the model changes
            for x, y, z, foot, u in columns(d, o)[::5 if lod == 2 else 1]:
                v = (-u[1], u[0])
                n = 1 if d['w'] < 13 else 2 if d['w'] < 26 else 3
                for k in range(n):
                    s = (k - (n - 1) / 2) * d['w'] * 0.55 / max(1, n - 1) if n > 1 else 0
                    c = (x + u[0] * s, y + u[1] * s, (z + foot - 2) / 2)
                    m.obox(c, (*u, 0), (*v, 0), (0, 0, 1), 1.0, 0.8, (z - foot + 2) / 2, faces='xXyY', col=CONC)
                if lod < 2:
                    m.obox((x, y, z - 0.7), (*u, 0), (*v, 0), (0, 0, 1), d['w'] * (0.42 if n > 1 else 0.36), 0.9, 0.7, faces='xXyYz', col=CONC)
        if meta:
            for d in decks:
                p = thin(d['p'], 80, 0.16)
                for a, q in zip(p, p[1:]):
                    L = math.dist(a[:2], q[:2])
                    if L < 1:
                        continue
                    c = ((a[0] + q[0]) / 2 - o[0], -((a[1] + q[1]) / 2 - o[1]), (a[2] + q[2]) / 2 + (WALL - THICK) / 2)
                    low = (a[2] + q[2] - a[3] - q[3]) / 2 < 4                  # near the ground: solid down to it
                    dz = 2.5 if low else 0
                    meta.obox((c[0], c[1], c[2] - dz), ((q[0] - a[0]) / L, -(q[1] - a[1]) / L), d['w'] / 2, L / 2, (WALL + THICK) / 2 + dz, 'Otoyol', grade=(q[2] - a[2]) / L)
                if lamps(d):                                                            # street lamps, one side then the other
                    p, run, k = d['p'], 0, 0
                    E = edges(p, d['w'])
                    for i in range(1, len(p)):
                        run += math.dist(p[i - 1][:2], p[i][:2])
                        if run > LAMPS / 2 + k * LAMPS:
                            t = 0.95 * (1 if k % 2 else -1)
                            k = math.ceil((run - LAMPS / 2) / LAMPS)
                            meta.light((p[i][0] - o[0] + E[i][0] * t, -(p[i][1] - o[1]) + E[i][1] * t, p[i][2] + 9), '#ffcf94', size=3.0, kind='lamp', intensity=0.75)
                if lamps(d) and length(d['p']) > 140:
                    p = thin(d['p'], 40)
                    E = edges(p, d['w'])
                    for k in (0.32, -0.32):
                        meta.lane([(q[0] - o[0] + e[0] * k * 2, -(q[1] - o[1]) + e[1] * k * 2, q[2] + 0.02) for q, e in zip(p, E)], 25 + 3 * k, (34, 150))
        return b
    return build


def districts():
    """Decks that lie together, in groups of at most MOST points (the detail level follows the distance to a group's box)."""
    mid = lambda d: d['p'][len(d['p']) // 2]
    key = lambda d: (math.floor(mid(d)[0] / CELL), math.floor(mid(d)[1] / CELL))
    cells = {}
    for d in D:
        cells.setdefault(key(d), []).append(d)
    out = []
    size = lambda c: sum(len(d['p']) for d in cells[c])
    left = set(cells)
    while left:
        c = max(left, key=lambda q: (size(q), q))
        group, n = [c], size(c)
        left.discard(c)
        for q in sorted(left, key=lambda q: (math.dist(q, c), q)):
            if max(abs(q[0] - c[0]), abs(q[1] - c[1])) <= 1 and n + size(q) <= MOST:
                group.append(q)
                n += size(q)
        left -= set(group)
        decks = [d for q in group for d in cells[q]]
        if sum(length(d['p']) for d in decks) > 250:
            out.append(decks)
    return sorted(out, key=lambda g: -sum(len(d['p']) for d in g))


def jobs():
    J = {}
    for k, decks in enumerate(districts()):
        X, Z = [q[0] for d in decks for q in d['p']], [q[1] for d in decks for q in d['p']]
        o, lid = (round((min(X) + max(X)) / 2), round((min(Z) + max(Z)) / 2)), f'fw_{k + 1:02d}'
        J[lid] = lambda lid=lid, decks=decks, o=o: export_landmark(lid, 'Otoyol', district(lid, decks, o), o, 0.0, [(0, 0)], dists=(800, 3500), extra={'base': 'absolute'})
    return J


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    part = [int(v) for v in args[args.index('--part') + 1].split('/')] if '--part' in args else (0, 1)
    for i, (lid, fn) in enumerate(jobs().items()):
        if i % part[1] == part[0] and (only is None or lid in only):
            reset_scene()
            fn()
