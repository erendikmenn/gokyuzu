"""San Francisco Bay waterfront: marinas (docks and moored boats), moored ships and the Hunters Point gantry crane.

One untextured, vertex-coloured model per region, so that the runtime draws each with one call (landmarks.js collapseLod).
Docks, boats and ship outlines: waterfront.json (tools/geo/waterfront_layout.mjs, from OpenStreetMap). y = 0 is the water.
Ships under way and at anchor are not here (src/world-sf/ships.js).

Sizes (metres; "est." = estimated from photographs):
  USS Hornet (CV-12)    266 x 28.3 (waterline beam); flight deck 17 above the water, island and mast est.; deck outline OSM
  SS Jeremiah O'Brien   134.6 x 17.3 (Liberty ship)      USS Pampanito   95 x 8.3 (Balao class)
  Balclutha             92 over all, hull est. 78 x 11.8, mast 44        Eureka   91.3 x 23.8 (299.5 x 78 ft)
  C. A. Thayer          hull 47.5 x 11, masts est.        cruise ship     290 x 36 (a common class at Pier 27), 54 high est.
  container ships       293-366 x 32-48 (Panamax to New Panamax), stacks and houses est.; which ship is in port is invented
  reserve fleet ships   200 x 30 est. (Alameda Point)
  Hunters Point crane   bridge 730 ft long, its top 182 ft above the pier (measured on the drawing "Hunters Point gantry
                        crane.svg", Wikimedia Commons, public drawing at 5 px per foot); 139.5 m with the missile test frame
                        (height in the map's building data; Wikipedia: "nearly 500 feet")
Usage: Blender -b -P blender/landmarks/waterfront.py -- [--only id,id]
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from lmkit import MB, HERE, material, reset_scene  # noqa: E402
from towers import Build, export_landmark  # noqa: E402

W = json.load(open(os.path.join(HERE, 'waterfront.json')))
CRANES = json.load(open(os.path.join(HERE, 'layout.json')))['sites']['cranes']
UP = (0, 0, 1)

GREY, NAVY, DECK = (0.27, 0.29, 0.31), (0.03, 0.05, 0.1), (0.13, 0.14, 0.15)
WHITE, CREAM, DARK, BOOT = (0.78, 0.78, 0.76), (0.62, 0.56, 0.43), (0.03, 0.035, 0.04), (0.2, 0.035, 0.025)
GLASS, WOOD, BLACK, ORANGE = (0.035, 0.05, 0.065), (0.23, 0.15, 0.09), (0.02, 0.02, 0.022), (0.72, 0.2, 0.03)


def mats(lid):
    return {'paint': material(f'{lid}_paint', color=(1, 1, 1), rough=0.55)}


# ------------------------------------------------------------------------------------------------ hulls
def hull(mb, L, B, deck, bow=0.0, col=GREY, boot=BOOT, boot_z=1.2, deck_col=DECK, fine=0.24, run=0.12, stern=0.75, rake=0.03, tuck=0.04, n=10, sheer_aft=0.0):
    """Hull above the water, +Y forward, centred. fine / run: length share of the narrowing bow / stern, stern: breadth of
    the transom, rake / tuck: how far bow / stern lean in at the waterline (share of L), bow: extra deck height forward."""
    ts = sorted(set([0.0, run * 0.4, run] + [run + (1 - fine - run) * k / 2 for k in (1, 2)] + [1 - fine + fine * k / max(2, n - 5) for k in range(1, max(2, n - 5) + 1)]))
    zs = [-0.8, boot_z, None]

    def ring(t, k):
        half = B / 2
        if t < run:
            half *= stern + (1 - stern) * math.sin(math.pi / 2 * t / run)
        if t > 1 - fine:
            s = (t - 1 + fine) / fine
            half *= 1 - s ** (1.7 if k < 2 else 2.4)
        low = (1 if k == 0 else 0.92 if k == 1 else 0)
        y = -L / 2 + tuck * L * low + t * L * (1 - (rake + tuck) * low)
        z = zs[k] if k < 2 else deck + bow * max(0, (t - 0.55) / 0.45) ** 2 + sheer_aft * max(0, (0.3 - t) / 0.3) ** 2
        return half, y, z
    for a, b in zip(ts[:-1], ts[1:]):
        for k, c in ((0, boot), (1, col)):
            h0, y0, z0 = ring(a, k); h1, y1, z1 = ring(b, k); h2, y2, z2 = ring(b, k + 1); h3, y3, z3 = ring(a, k + 1)
            mb.quad((h0, y0, z0), (h1, y1, z1), (h2, y2, z2), (h3, y3, z3), col=c)
            mb.quad((-h1, y1, z1), (-h0, y0, z0), (-h3, y3, z3), (-h2, y2, z2), col=c)
        h0, y0, z0 = ring(a, 2); h1, y1, z1 = ring(b, 2)
        if h1 < 0.05:
            mb.tri((-h0, y0, z0), (h0, y0, z0), (0, y1, z1), col=deck_col)
        else:
            mb.quad((-h0, y0, z0), (h0, y0, z0), (h1, y1, z1), (-h1, y1, z1), col=deck_col)
    for k, c in ((0, boot), (1, col)):
        h0, y0, z0 = ring(0, k); h1, y1, z1 = ring(0, k + 1)
        mb.quad((-h0, y0, z0), (h0, y0, z0), (h1, y1, z1), (-h1, y1, z1), col=c)


def block(mb, x0, x1, y0, y1, z0, z1, col, faces='xXyYZ'):
    mb.box((x0, y0, z0), (x1, y1, z1), faces=faces, col=col)


def house(mb, w, y0, y1, z0, levels, h=2.7, col=WHITE, glass=GLASS, lod=0, shrink=0.0):
    """Decks of a deckhouse with a dark window band each; returns its top."""
    if lod == 2:
        block(mb, -w / 2, w / 2, y0, y1, z0, z0 + levels * h, col)
        return z0 + levels * h
    for k in range(levels):
        s = k * shrink
        z = z0 + k * h
        block(mb, -w / 2 + s, w / 2 - s, y0 + s, y1 - s, z, z + h, col)
        e = 0.06
        block(mb, -w / 2 + s - e, w / 2 - s + e, y0 + s - e, y1 - s + e, z + h * 0.42, z + h * 0.72, glass, 'xXyY')
    return z0 + levels * h


def mast(mb, x, y, z0, z1, r=0.35, col=CREAM):
    mb.cylinder((x, y, z0), r, z1 - z0, 5, r_top=r * 0.6, cap_top=False, col=col, smooth=False)


# ------------------------------------------------------------------------------------------------ boats and docks
TINTS = [(0.8, 0.8, 0.78), (0.8, 0.8, 0.78), (0.74, 0.75, 0.76), (0.77, 0.74, 0.66), (0.8, 0.8, 0.78), (0.025, 0.05, 0.14), (0.78, 0.78, 0.76), (0.28, 0.03, 0.03)]
COVERS = [(0.03, 0.08, 0.25), (0.05, 0.2, 0.22), (0.5, 0.47, 0.4), (0.03, 0.12, 0.07), (0.2, 0.2, 0.2), (0.03, 0.08, 0.25)]


def boat(mb, x, z, heading, L, kind, tint, lod, k):
    c, s = math.cos(-heading), math.sin(-heading)
    P = lambda px, py, pz: (x + px * c - py * s, -z + px * s + py * c, pz)
    B = L * (0.29 if kind == 0 else 0.33) if L < 14 else L * 0.24
    h = 0.55 + 0.055 * L
    hullc, deckc, cover = TINTS[tint], (0.7, 0.69, 0.65), COVERS[k % len(COVERS)]
    b, y0, y1, ym = B / 2, -L / 2, L / 2, L * 0.12
    if lod == 2:
        pts = [(-b * 0.9, y0), (b * 0.9, y0), (0, y1)]
        for i in range(3):
            p, q = pts[i], pts[(i + 1) % 3]
            mb.quad(P(*p, -0.2), P(*q, -0.2), P(*q, h), P(*p, h), col=hullc)
        mb.tri(P(*pts[0], h), P(*pts[1], h), P(*pts[2], h), col=deckc)
        return
    pts = [(-b * 0.82, y0), (b * 0.82, y0), (b, ym), (b * 0.62, L * 0.34), (0, y1), (-b * 0.62, L * 0.34), (-b, ym)] if lod == 0 else [(-b * 0.85, y0), (b * 0.85, y0), (b, ym), (0, y1), (-b, ym)]
    bow = [0, 0, 0.05 * h, 0.2 * h, 0.35 * h, 0.2 * h, 0.05 * h] if lod == 0 else [0, 0, 0.05 * h, 0.35 * h, 0.05 * h]
    n = len(pts)
    for i in range(n):
        p, q = pts[i], pts[(i + 1) % n]
        mb.quad(P(p[0] * 0.86, p[1] * 0.95, -0.25), P(q[0] * 0.86, q[1] * 0.95, -0.25), P(*q, h + bow[(i + 1) % n]), P(*p, h + bow[i]), col=hullc)
    i0 = mb.add_verts([P(*p, h + bow[i]) for i, p in enumerate(pts)], deckc)
    mb.face(tuple(range(i0, i0 + n)), [(0, 0)] * n)

    def cab(xb, ya, yb, za, zb, inx, iny, col):
        lo = [(-xb, ya), (xb, ya), (xb, yb), (-xb, yb)]
        hi = [(-xb + inx, ya + iny * 0.3), (xb - inx, ya + iny * 0.3), (xb - inx, yb - iny), (-xb + inx, yb - iny)]
        for i in range(4):
            j = (i + 1) % 4
            mb.quad(P(*lo[i], za), P(*lo[j], za), P(*hi[j], zb), P(*hi[i], zb), col=col[0])
        mb.quad(*[P(*q, zb) for q in hi], col=col[1])
    if kind == 0:   # sailing boat: low coachroof, mast, boom under its sail cover
        cab(b * 0.55, -L * 0.12, L * 0.24, h, h + 0.5, b * 0.12, 0.7, (GLASS if L > 9 and lod == 0 else WHITE, WHITE))
        hm, my = L * 1.18 + 1.5, L * 0.13
        r = 0.09 if lod == 0 else 0.13
        for a in range(3):
            t0, t1 = a * 2.094, (a + 1) * 2.094
            mb.quad(P(r * math.cos(t0), my + r * math.sin(t0), h), P(r * math.cos(t1), my + r * math.sin(t1), h), P(r * math.cos(t1), my + r * math.sin(t1), hm), P(r * math.cos(t0), my + r * math.sin(t0), hm), col=(0.6, 0.61, 0.62))
        if lod == 0:
            cab(0.17, my - L * 0.42, my, h + 1.15, h + 1.5, 0.08, 0.0, (cover, cover))
    else:           # motor boat: glazed cabin, hard top or canvas
        big = L > 12
        z1 = h + (1.3 if L < 9 else 1.9)
        cab(b * 0.72, -L * 0.2, L * 0.2, h, z1, b * 0.14, L * 0.09, (GLASS, WHITE if k % 3 else cover))
        if big and lod == 0:
            cab(b * 0.5, -L * 0.16, L * 0.03, z1, z1 + 1.5, b * 0.08, L * 0.03, (WHITE, cover))
        elif k % 2 and lod == 0:
            cab(b * 0.7, -L * 0.44, -L * 0.21, h, h + 0.9, b * 0.1, 0.1, (cover, cover))


def region(rid, docks, boats, origin):
    ox, oz = origin

    def build(lod):
        b = Build(rid, 'Marina', lod, mats(rid))
        mb = b.mb['paint']
        for x0, z0, x1, z1, w in docks:
            d = math.hypot(x1 - x0, z1 - z0)
            if d < 1 or (lod == 2 and w < 1.6):
                continue
            tone = (0.36, 0.34, 0.3) if w > 1.6 else (0.4, 0.38, 0.34)
            z = 0.2 if w > 1.6 else 0.15                                     # (the fingers end inside the walkway: two in one plane flicker)
            mb.beam((x0 - ox, oz - z0, z), (x1 - ox, oz - z1, z), w, 0.8, col=tone, caps=lod == 0)
            if b.meta and w > 1.9 and d > 30:
                for t in np.arange(12, d, 45):
                    b.meta.light((x0 + (x1 - x0) * t / d - ox, oz - z0 - (z1 - z0) * t / d, 2.6), '#ffd9a0', size=1.6, kind='lamp', intensity=0.7)
        for k, (x, z, h, L, kind, tint) in enumerate(boats):
            boat(mb, x - ox, z - oz, h, L, kind, tint, lod, k)
        return b
    return build


# ------------------------------------------------------------------------------------------------ finger piers
CONC, PILE, STUCCO, TRIM = (0.24, 0.25, 0.255), (0.045, 0.045, 0.042), (0.6, 0.56, 0.46), (0.72, 0.69, 0.6)


def piers(origin):
    """Decks on piles with their edge beam, and the arched bulkhead fronts at the street end (typical ones, estimated)."""
    ox, oz = origin
    P = lambda x, z: (x - ox, oz - z)

    def build(lod):
        b = Build('sf_piers', 'Embarcadero İskeleleri', lod, mats('sf_piers'))
        mb = b.mb['paint']
        for d in W['piers']['decks']:
            y, rings = d['y'], [[P(*p) for p in d['p']]] + [[P(*p) for p in o] for o in d['o']]
            for r in rings:
                n = len(r)
                area = sum(r[i][0] * r[(i + 1) % n][1] - r[(i + 1) % n][0] * r[i][1] for i in range(n))
                if (area < 0) == (r is rings[0]):
                    r.reverse()
                for i in range(n):
                    (xa, ya), (xb, yb) = r[i], r[(i + 1) % n]
                    L = math.hypot(xb - xa, yb - ya)
                    if L < 0.3:
                        continue
                    ux, uy = (xb - xa) / L, (yb - ya) / L
                    mb.quad((xa, ya, y - 1.1), (xb, yb, y - 1.1), (xb, yb, y), (xa, ya, y), col=CONC)
                    if lod == 2:
                        mb.quad((xa, ya, -0.6), (xb, yb, -0.6), (xb, yb, y - 1.1), (xa, ya, y - 1.1), col=PILE)
                        continue
                    k = 0.7       # the dark under the deck stands back; piles in front of it
                    ia, ib = (xa - uy * k, ya + ux * k), (xb - uy * k, yb + ux * k)
                    mb.quad((*ia, -0.6), (*ib, -0.6), (*ib, y - 1.0), (*ia, y - 1.0), col=PILE)
                    for t in np.arange(2.5, L - 1, 5.0 if lod == 0 else 10.0):
                        c = (xa + ux * t - uy * 0.3, ya + uy * t + ux * 0.3)
                        w = 0.22 if lod == 0 else 0.4
                        mb.quad((c[0] - ux * w, c[1] - uy * w, -0.6), (c[0] + ux * w, c[1] + uy * w, -0.6), (c[0] + ux * w, c[1] + uy * w, y - 1.0), (c[0] - ux * w, c[1] - uy * w, y - 1.0), col=(0.2, 0.17, 0.13))
            hull2d = rings[0]
            for h in rings[1:]:   # holes: a slit to the nearest corner makes one outline
                i, j = min(((i, j) for i in range(len(hull2d)) for j in range(len(h))), key=lambda q: math.dist(hull2d[q[0]], h[q[1]]))
                hull2d = hull2d[:i + 1] + h[j:] + h[:j + 1] + hull2d[i:]
            mb.polygon([(*p, y) for p in hull2d], col=CONC)
            if b.meta:
                n = len(rings[0])
                for i in range(n):
                    a, c = rings[0][i], rings[0][(i + 1) % n]
                    L = math.dist(a, c)
                    for t in np.arange(15, L - 5, 38):
                        b.meta.light((a[0] + (c[0] - a[0]) * t / L, a[1] + (c[1] - a[1]) * t / L, y + 4.5), '#ffd29a', size=2.2, kind='lamp', intensity=0.8)
        for f in W['piers']['fronts']:
            k = MB()          # +Y towards the street, x across, z = 0 the street
            w, h = f['w'] / 2 + 1.0, 11.0
            block(k, -w, w, -2.2, 0, -1.5, h, STUCCO)
            block(k, -w - 0.3, w + 0.3, -2.4, 0.35, h - 1.6, h - 1.0, TRIM)
            block(k, -w - 0.3, w + 0.3, -2.4, 0.35, h, h + 0.5, TRIM)
            block(k, -w, w, -0.01, 0.12, -1.5, 1.0, TRIM, 'xXYZ')

            def arch(x, half, z0, spring, col, y):
                pts = [(x + half, y, z0), (x - half, y, z0), (x - half, y, spring)] + [(x - half * math.cos(a), y, spring + half * math.sin(a)) for a in np.linspace(0, math.pi, 9 if lod == 0 else 5)[1:-1]] + [(x + half, y, spring)]
                i0 = k.add_verts(pts, col)
                k.face(tuple(range(i0, i0 + len(pts))), [(0, 0)] * len(pts))
            c = min(8.5, w * 0.42)
            top = h + 4.0
            block(k, -c, c, -2.6, 0.7, -1.5, top - 1.6, STUCCO)
            for s in (-1, 1):     # corner piers of the pavilion
                block(k, s * c - 1.3, s * c + 1.3, -2.8, 1.0, -1.5, top - 1.2, TRIM)
            block(k, -c - 1.7, c + 1.7, -3.0, 1.3, top - 1.6, top - 1.0, TRIM)
            for s, y in ((1, 0.9), (-1, -2.8)):     # pediment
                k.tri_facing((-c - 1.2, y, top - 1.0), (c + 1.2, y, top - 1.0), (0, y, top + 1.8), (0, s, 0), col=STUCCO)
            for s in (-1, 1):
                k.quad_facing((s * (c + 1.6), -3.0, top - 1.0), (s * (c + 1.6), 1.3, top - 1.0), (0, 1.3, top + 2.1), (0, -3.0, top + 2.1), (s * 0.3, 0, 1), col=TRIM)
            half = min(c - 1.9, 5.2)
            arch(0, half + 0.7, -0.2, top - 3.3 - half, TRIM, 0.74)
            arch(0, half, -0.2, top - 3.3 - half, (0.05, 0.05, 0.05), 0.78)
            if lod < 2:
                x = c + 4.6
                while x < w - 2.0:
                    for s in (-1, 1):
                        arch(s * x, 1.75, 1.2, h - 4.6, TRIM, 0.05)
                        arch(s * x, 1.4, 1.4, h - 4.6, GLASS, 0.08)
                    x += 5.2
                k.cylinder((0, -1, top + 1.5), 0.14, 9, 4, r_top=0.08, cap_top=False, col=WHITE, smooth=False)
            hd = math.atan2(f['dx'], -f['dz'])
            at = P(f['x'], f['z'])
            mb.merge(k, (at[0], at[1], f['y']), -hd)
            if b.meta:
                b.meta.obox((at[0] - math.sin(hd) * 1, at[1] - math.cos(hd) * 1, f['y'] + h / 2 - 0.5), (math.sin(hd), math.cos(hd)), w, 1.6, h / 2 + 0.8, 'Embarcadero İskeleleri')
                b.meta.obox((at[0] - math.sin(hd) * 1, at[1] - math.cos(hd) * 1, f['y'] + top / 2), (math.sin(hd), math.cos(hd)), c + 1.3, 2.0, top / 2, 'Embarcadero İskeleleri')
        return b
    return build


# ------------------------------------------------------------------------------------------------ ships (+Y bow, centred, water at 0)
def container_ship(mb, L, B, lod, booms, seed, hullc, top=39.0):
    """booms: local y of the crane booms above it: the bridge house stands clear of them."""
    rnd = random.Random(seed)
    fb = 12.5 if L > 320 else 10.5
    hull(mb, L, B, fb, bow=4.5, col=hullc, deck_col=(0.2, 0.09, 0.06), fine=0.22, run=0.1, stern=0.9, boot_z=3.0, n=10 if lod < 2 else 8)

    def clear(y, r=11):
        for d in range(0, 80, 2):
            for q in (y + d, y - d):
                if all(abs(q - v) > r for v in booms):
                    return q
        return y
    yb, yf = (clear(L * 0.2), clear(-L * 0.27)) if L > 320 else (clear(-L * 0.24), None)
    zt = house(mb, B * 0.96, yb - 6, yb + 6, fb, 9 if L > 320 else 8, h=3.3, lod=lod)
    block(mb, -B / 2 - 1, B / 2 + 1, yb - 3.5, yb + 5, zt, zt + 3.2, GLASS if lod < 2 else WHITE)
    block(mb, -B / 2 - 1.2, B / 2 + 1.2, yb - 4, yb + 5.4, zt + 3.2, zt + 3.7, WHITE)
    mast(mb, 0, yb, zt + 3.7, zt + 12, 0.5, WHITE)
    fy = yf if yf is not None else yb - 13
    block(mb, -B * 0.2, B * 0.2, fy - 6, fy + 5, fb, fb + 22 if yf is not None else zt - 1, WHITE)
    block(mb, -5, 5, fy - 5, fy + 3, fb + 22 if yf is not None else zt - 1, (fb + 30) if yf is not None else zt + 5, hullc)
    cols = [(0.32, 0.05, 0.03), (0.03, 0.09, 0.24), (0.5, 0.5, 0.48), (0.42, 0.14, 0.03), (0.03, 0.19, 0.12), (0.45, 0.02, 0.17), (0.22, 0.23, 0.24), (0.3, 0.05, 0.03), (0.04, 0.2, 0.36)]
    bay, y = 13.4, -L * 0.46
    while y < L * 0.4:
        s = max(0, (y / L + 0.5 - 0.78) / 0.22)
        half = B / 2 * (1 - s ** 2.2) - 0.3
        near = min(abs(y + 6.5 - yb), abs(y + 6.5 - fy))
        if near > 13.5 and half > 6:
            tall = min(8, int((top - fb - 2) / 2.6))
            lv = max(2, rnd.choice([tall, tall, tall - 1, tall - 2, tall - 4]))
            groups = 8 if lod == 0 else 3 if lod == 1 else 1
            for g in range(groups):
                x0, x1 = -half + 2 * half * g / groups, -half + 2 * half * (g + 1) / groups
                z = fb + 1.6
                left = max(1, lv - (rnd.random() < 0.3)) if lod == 0 else lv
                while left > 0:
                    t = min(left, rnd.choice([1, 2, 2]) if lod == 0 else left)
                    block(mb, x0 + 0.05, x1 - 0.05, y, y + 12.2, z, z + t * 2.6 - 0.05, rnd.choice(cols) if lod < 2 or g else cols[(int(y) // 13) % len(cols)], 'xXyYZ' if left == t or lod else 'xXyY')
                    z += t * 2.6
                    left -= t
            block(mb, -half, half, y, y + 12.4, fb, fb + 1.6, (0.16, 0.07, 0.05), 'xXyY')
        y += bay
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, fb + 3)), ((-B / 2, -L * 0.46, fb), (B / 2, L * 0.38, 33)), ((-B / 2, yb - 6, 30), (B / 2, yb + 6, zt + 5)), ((-6, fy - 6, 30), (6, fy + 5, 44))]


def cruise_ship(mb, L, B, lod):
    hull(mb, L, B, 13, bow=5, col=WHITE, boot=(0.03, 0.06, 0.2), boot_z=1.6, deck_col=(0.3, 0.42, 0.45), fine=0.26, stern=0.85, n=12)
    if lod < 2:
        for z in (5.2, 8.4, 11.2):
            for sx in (-1, 1):
                block(mb, sx * B / 2 - 0.08 * (sx < 0), sx * B / 2 + 0.08 * (sx > 0), -L * 0.36, L * 0.22, z, z + 0.9, GLASS, 'xX')
    z = 13.0
    decks = [(-0.44, 0.32), (-0.44, 0.31), (-0.43, 0.3), (-0.42, 0.29), (-0.41, 0.28), (-0.4, 0.27), (-0.38, 0.26), (-0.36, 0.25), (-0.33, 0.24)]
    for k, (a, b) in enumerate(decks):
        w = B * (0.9 if k < 2 else 1.0) / 2
        if lod == 2:
            if k == 0:
                block(mb, -B / 2, B / 2, L * a, L * b, z, z + 2.9 * len(decks), (0.6, 0.61, 0.62))
        else:
            block(mb, -w + 0.9, w - 0.9, L * a, L * b - k * 0.2, z, z + 2.9, GLASS, 'xXyY')
            block(mb, -w, w, L * a - 0.6, L * b, z + 1.9, z + 2.9, WHITE, 'xXyYZz')
            if k >= 2 and lod == 0:   # balcony dividers
                for y in np.arange(L * a + 3, L * b - 6, 6.0):
                    for sx in (-1, 1):
                        block(mb, sx * (w - 0.45) - 0.45, sx * (w - 0.45) + 0.45, y, y + 0.35, z, z + 1.9, WHITE, 'yY' + ('X' if sx > 0 else 'x'))
        z += 2.9
    for k in range(9 if lod < 2 else 0):   # lifeboats
        y = -L * 0.32 + k * L * 0.062
        for sx in (-1, 1):
            block(mb, sx * (B / 2 + 0.6) - 1.7, sx * (B / 2 + 0.6) + 1.7, y, y + 11, 14.2, 15.6, WHITE)
            block(mb, sx * (B / 2 + 0.6) - 1.6, sx * (B / 2 + 0.6) + 1.6, y + 0.6, y + 10.4, 15.6, 17.0, ORANGE)
    block(mb, -B / 2 + 1, B / 2 - 1, L * 0.19, L * 0.25, z, z + 3.0, WHITE)
    block(mb, -B / 2 + 0.9, B / 2 - 0.9, L * 0.2, L * 0.251, z + 1.0, z + 2.3, GLASS, 'xXY')
    for y in (-L * 0.02, -L * 0.12):   # pools
        block(mb, -6, 6, y - 9, y + 9, z, z + 0.4, (0.03, 0.35, 0.5))
    block(mb, -B * 0.42, B * 0.42, -L * 0.3, -L * 0.2, z, z + 3.6, WHITE)
    mb.prism([(-6, -L * 0.29), (6, -L * 0.29), (5, -L * 0.23), (-5, -L * 0.23)], z + 3.6, z + 14, col=(0.05, 0.1, 0.28))
    mast(mb, 0, L * 0.2, z + 3, z + 15, 0.7, WHITE)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 14)), ((-B / 2, -L * 0.44, 13), (B / 2, L * 0.32, z + 3)), ((-6, -L * 0.29, z), (6, -L * 0.23, z + 14))]


def liberty_ship(mb, lod):
    L, B = 134.6, 17.3
    hull(mb, L, B, 7.0, bow=2.6, col=GREY, deck_col=(0.17, 0.15, 0.13), fine=0.2, stern=0.45, run=0.16, sheer_aft=1.0, n=9)
    z = house(mb, 14.5, -11, 7, 7.0, 3, h=2.6, col=GREY, lod=lod)
    block(mb, -8.5, 8.5, -2, 6, z, z + 2.4, GREY)
    mb.cylinder((0, -5, z), 1.7, 9, 8 if lod < 2 else 5, col=GREY)
    house(mb, 9, -52, -44, 7.6, 1, h=2.6, col=GREY, lod=lod)
    for y in (32, 13, -28):
        mast(mb, 0, y, 7, 28, 0.5, CREAM)
        block(mb, -4, 4, y - 1.2, y + 1.2, 19, 19.8, CREAM)
        if lod < 2:
            for sx in (-1, 1):
                for sy in (-1, 1):
                    mb.beam((sx * 2.4, y + sy * 1.5, 9), (sx * 3.2, y + sy * 14, 20), 0.4, 0.4, caps=False, col=CREAM)
    for y in (45, 22, -20, -37):
        block(mb, -3.4, 3.4, y - 5, y + 5, 7.0, 8.4, (0.2, 0.2, 0.18))
    for y in (57, -60):
        mb.cylinder((0, y, 8.4), 2.4, 1.5, 8, col=GREY, smooth=False)
        mb.beam((0, y, 10.2), (0, y + (5 if y > 0 else -5), 11), 0.3, 0.3, col=GREY)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 9)), ((-8.5, -11, 7), (8.5, 7, 17)), ((-1.8, -7, 15), (1.8, -3, 24))]


def submarine(mb, lod):
    L, B = 95.0, 8.3
    hull(mb, L, B, 3.0, bow=1.6, col=(0.09, 0.1, 0.11), boot=BLACK, boot_z=0.4, deck_col=(0.05, 0.05, 0.05), fine=0.34, run=0.3, stern=0.18, n=9)
    mb.prism([(-1.4, -7), (1.4, -7), (1.6, 4), (0, 8), (-1.6, 4)], 3.0, 7.2, col=(0.1, 0.11, 0.12))
    mb.cylinder((0, 0.5, 7.2), 0.45, 5.5, 6, col=(0.1, 0.11, 0.12))
    mb.cylinder((0, -1.8, 7.2), 0.35, 6.5, 6, col=(0.1, 0.11, 0.12))
    for y in (-16, 14):
        mb.cylinder((0, y, 3.0), 1.1, 1.2, 6, col=(0.1, 0.11, 0.12))
        mb.beam((0, y, 4.6), (0, y + (6 if y > 0 else -6), 5.2), 0.3, 0.3, col=(0.1, 0.11, 0.12))
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 4.6)), ((-1.6, -7, 3), (1.6, 8, 12))]


def square_rigger(mb, lod, L=78.0, B=11.8, masts=((23, 41), (-2, 44), (-25, 37)), hullc=(0.03, 0.03, 0.035), yards=True, sprit=14):
    hull(mb, L, B, 5.0, bow=1.6, col=hullc, boot=BOOT, boot_z=0.9, deck_col=WOOD, fine=0.3, run=0.22, stern=0.42, sheer_aft=0.9, n=9)
    if lod < 2:
        for sx in (-1, 1):   # the painted strake
            mb.beam((sx * (B / 2 + 0.02), -L * 0.3, 3.6), (sx * (B / 2 + 0.02), L * 0.2, 3.6), 0.12, 0.9, col=WHITE)
    house(mb, 6, 4, 13, 5.0, 1, h=2.4, col=WHITE, lod=2)
    house(mb, 5, -L * 0.42, -L * 0.3, 5.2, 1, h=2.0, col=WHITE, lod=2)
    mb.beam((0, L / 2 - 4, 6.8), (0, L / 2 + sprit, 11.5), 0.6, 0.6, col=(0.4, 0.27, 0.12))
    for y, h in masts:
        mast(mb, 0, y, 5, h, 0.42, (0.4, 0.27, 0.12))
        if yards:
            for k, t in enumerate((0.36, 0.5, 0.62, 0.74, 0.86)):
                if lod == 2 and k % 2:
                    continue
                w = 13.5 * (1 - 0.13 * k)
                mb.beam((-w, y + 0.6, h * t), (w, y + 0.6, h * t), 0.36, 0.36, col=(0.33, 0.22, 0.1))
        if lod == 0:   # shrouds and stays
            for sx in (-1, 1):
                for d in (-2.2, 0, 2.2):
                    mb.beam((sx * B / 2, y + d - 1.5, 5.4), (0, y, h * 0.62), 0.09, 0.09, caps=False, col=DARK)
            mb.beam((0, y, h * 0.9), (0, min(y + 22, L / 2 + sprit - 1), 11 if y + 22 > L / 2 else 8), 0.09, 0.09, caps=False, col=DARK)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 6.5))] + [((-0.8, y - 0.8, 5), (0.8, y + 0.8, h)) for y, h in masts]


def steam_ferry(mb, lod):   # Eureka: double-ended paddle ferry
    L, B = 91.3, 23.8
    hull(mb, L, B, 3.4, col=WHITE, boot=BLACK, boot_z=1.6, deck_col=WOOD, fine=0.3, run=0.3, stern=0.35, rake=0.01, tuck=0.01, n=9)
    house(mb, B - 1.6, -L * 0.36, L * 0.36, 3.4, 2, h=4.0, lod=lod)
    block(mb, -B / 2 + 2.5, B / 2 - 2.5, -L * 0.33, L * 0.33, 11.4, 12.0, (0.3, 0.31, 0.31))
    house(mb, 6, -14, 14, 12.0, 1, h=2.4, lod=lod)
    mb.cylinder((0, 4, 12), 1.5, 11, 8, col=BLACK)
    for y in (-26, 26):
        house(mb, 4.5, y - 2.2, y + 2.2, 12.0, 1, h=3.2, lod=lod)
    for y in (-37, 37):
        mast(mb, 0, y, 11, 21, 0.25, WHITE)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 4)), ((-B / 2, -L * 0.36, 3), (B / 2, L * 0.36, 15)), ((-1.6, 2, 12), (1.6, 6, 23))]


def party_boat(mb, lod, L, B, levels, wheel=False):
    hull(mb, L, B, 2.6, bow=0.8, col=WHITE, boot=(0.04, 0.08, 0.2), boot_z=0.5, deck_col=(0.4, 0.4, 0.38), fine=0.25, n=8)
    z = house(mb, B - 1.4, -L * 0.42, L * 0.3, 2.6, levels, h=2.9, lod=lod, shrink=0.35)
    block(mb, -2.6, 2.6, L * 0.12, L * 0.22, z, z + 2.6, WHITE)
    if wheel:
        mb.obox((0, -L / 2 - 1.5, 2.6), (1, 0, 0), (0, 1, 0), UP, B * 0.36, 2.6, 2.8, col=(0.42, 0.03, 0.03))
        for sx in (-1, 1):
            mb.cylinder((sx * 2.2, L * 0.2, z), 0.5, 9, 6, col=BLACK)
    else:
        mast(mb, 0, 0, z, z + 6, 0.2, WHITE)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 3.4)), ((-B / 2, -L * 0.42, 2), (B / 2, L * 0.3, z + 1))]


def yacht_potomac(mb, lod):
    L, B = 50.3, 7.2
    hull(mb, L, B, 3.2, bow=1.0, col=WHITE, boot=(0.03, 0.12, 0.08), boot_z=0.4, deck_col=WOOD, fine=0.3, stern=0.6, n=8)
    z = house(mb, 5.6, -14, 11, 3.2, 1, h=2.5, lod=lod)
    house(mb, 4.4, 2, 8, z, 1, h=2.4, lod=lod)
    for y in (-1.5, -8):
        mb.cylinder((0, y, z), 0.9, 5, 7, col=CREAM)
    mast(mb, 0, 15, 3, 17, 0.2); mast(mb, 0, -13, 5, 14, 0.18)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 6)), ((-1, -9, 5), (1, 8, 11))]


def lightship(mb, lod):
    L, B, red = 39.3, 9.1, (0.45, 0.03, 0.02)
    hull(mb, L, B, 3.6, bow=1.6, col=red, boot=BOOT, boot_z=0.4, deck_col=WOOD, fine=0.3, stern=0.5, sheer_aft=0.5, n=8)
    house(mb, 5.2, -9, 8, 3.6, 1, h=2.4, col=WHITE, lod=lod)
    mb.cylinder((0, -1, 6), 0.9, 5, 7, col=CREAM)
    for y in (10, -11):
        mast(mb, 0, y, 3.6, 18, 0.45, CREAM)
        mb.cylinder((0, y, 18), 0.9, 1.8, 6, col=GLASS)
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 6.5)), ((-1, -12, 5), (1, 11, 20))]


def reserve_ship(mb, lod, L=200.0, B=30.0):
    hull(mb, L, B, 13, bow=3, col=(0.33, 0.35, 0.36), deck_col=(0.24, 0.1, 0.07), fine=0.2, stern=0.88, boot_z=2.4, n=9)
    z = house(mb, B - 3, -L * 0.36, -L * 0.24, 13, 5, h=2.9, lod=lod)
    block(mb, -B / 2, B / 2, -L * 0.25, -L * 0.22, z, z + 2.6, WHITE)
    block(mb, -3.5, 3.5, -L * 0.35, -L * 0.3, z, z + 7, (0.33, 0.35, 0.36))
    for sx in (-1, 1):   # funnel bands of the reserve fleet
        block(mb, sx * 3.5 - 0.05, sx * 3.5 + 0.05, -L * 0.35, -L * 0.3, z + 4.6, z + 5.4, (0.03, 0.08, 0.3), 'xX')
    for y in (-0.08, 0.1, 0.28):
        for sx in (-1, 1):
            mb.cylinder((sx * 9, y * L, 13), 1.3, 12, 7, col=CREAM)
            mb.beam((sx * 9, y * L, 24.5), (sx * 5, y * L + 21, 27), 1.0, 1.2, col=CREAM)
    for y in (-0.15, 0.01, 0.19, 0.35):
        block(mb, -9 if y < 0.3 else -6, 9 if y < 0.3 else 6, y * L - 9, y * L + 9, 13, 15.2, (0.3, 0.31, 0.3))
    return [((-B / 2, -L / 2, -1), (B / 2, L / 2, 16)), ((-B / 2, -L * 0.36, 13), (B / 2, -L * 0.22, z + 3))]


def pca_frame(outline):
    P = np.array(outline, float)
    c = (P.max(0) + P.min(0)) / 2
    q = P - P.mean(0)
    w, v = np.linalg.eigh(q.T @ q)
    d = v[:, 1]
    return P, d


def ship_pose(name, toward):
    """Centre, heading and length from a mapped outline; toward: a world direction (x, z) the bow points to."""
    P, d = pca_frame(W['ships'][name])
    if d[0] * toward[0] + d[1] * toward[1] < 0:
        d = -d
    r = np.array([-d[1], d[0]])
    a, b = P @ d, P @ r
    c = d * (a.max() + a.min()) / 2 + r * (b.max() + b.min()) / 2
    return (float(c[0]), float(c[1])), math.atan2(d[0], -d[1]), float(a.max() - a.min())


def hornet(mb, lod):
    """The flight deck is the mapped outline; hull, island and markings are placed on it."""
    c, h, _ = ship_pose('USS Hornet (CV 12)', (1, 0))
    fx, fz = math.sin(h), -math.cos(h)
    rx, rz = -fz, fx
    P = [((x - c[0]) * rx + (z - c[1]) * rz, (x - c[0]) * fx + (z - c[1]) * fz) for x, z in W['ships']['USS Hornet (CV 12)']]
    if lod:   # fewer corners from afar
        keep = [P[0]]
        for p in P[1:]:
            if math.dist(p, keep[-1]) > (4 if lod == 1 else 12):
                keep.append(p)
        P = keep
    area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
    if area < 0:
        P = P[::-1]
    L, zd = 262.0, 17.0
    hull(mb, L, 28.3, 13.4, bow=2.6, col=GREY, boot=BLACK, boot_z=1.0, deck_col=GREY, fine=0.3, run=0.14, stern=0.62, rake=0.045, tuck=0.03, n=12)
    mb.prism(P, zd - 1.1, zd, bottom=lod < 2, col=DECK)
    block(mb, -15.0, 15.0, -118, 100, 10.5, zd - 1.0, GREY, 'xXyY')   # hangar sides
    if lod < 2:
        for y0, y1, sx in ((-70, -52, 1), (-20, -2, -1), (40, 58, 1), (70, 86, -1), (-108, -92, -1)):   # openings in them
            block(mb, sx * 15.06 - 0.02, sx * 15.06 + 0.02, y0, y1, 10.8, 15.6, BLACK, 'xX')
        q = zd + 0.05

        def line(x0, y0, x1, y1, w=0.9, col=WHITE):
            d = math.hypot(x1 - x0, y1 - y0)
            nx, ny = -(y1 - y0) / d * w / 2, (x1 - x0) / d * w / 2
            mb.quad_facing((x0 - nx, y0 - ny, q), (x1 - nx, y1 - ny, q), (x1 + nx, y1 + ny, q), (x0 + nx, y0 + ny, q), UP, col=col)
        a = math.radians(10.5)   # the angled deck of the 1956 refit
        ay0, al = -122.0, 158.0
        X = lambda off, t: (3.0 + off * math.cos(a) - t * math.sin(a), ay0 + off * math.sin(a) + t * math.cos(a))
        for off in (-10.0, 10.0):
            line(*X(off, 4), *X(off, al - (18 if off > 0 else 6)))
        for t in range(6, int(al) - 14, 14):
            line(*X(0, t), *X(0, t + 8), 0.7)
        for x in (-7.5, 7.5):   # catapult tracks forward
            line(x, 40, x * 0.75, 124, 0.7, (0.3, 0.31, 0.32))
        for dx, segs in ((-4.2, ((0, -4.5, 0, 4.5),)), (3.2, ((-2, 4.5, 2, 4.5), (2, 4.5, 2, 0), (2, 0, -2, 0), (-2, 0, -2, -4.5), (-2, -4.5, 2, -4.5)))):   # hull number on the bow
            for x0, y0, x1, y1 in segs:
                line(dx + x0, 112 + y0, dx + x1, 112 + y1, 1.1)
    ix = max(p[0] for p in P if -30 < p[1] < 25) - 7.0   # the island stands on the starboard edge
    ix = min(ix, 17.5)
    block(mb, ix - 4, ix + 4, -26, 18, zd, zd + 7.5, GREY)
    block(mb, ix - 3.6, ix + 4.2, -8, 17, zd + 7.5, zd + 13, GREY)
    if lod < 2:
        block(mb, ix - 3.7, ix + 4.3, 4, 17.1, zd + 10.2, zd + 11.6, GLASS, 'xXY')
        block(mb, ix - 4.05, ix + 4.05, -24, 14, zd + 3.4, zd + 4.4, DARK, 'xX')
    block(mb, ix - 3, ix + 3.5, 2, 14, zd + 13, zd + 16, GREY)
    mb.prism([(ix - 3, -24), (ix + 3, -24), (ix + 3, -9), (ix - 3, -9)], zd + 7.5, zd + 17.5, col=GREY)   # funnel
    block(mb, ix - 2.4, ix + 2.4, -22.5, -10.5, zd + 17.5, zd + 18, BLACK)
    mast(mb, ix, -3, zd + 13, zd + 33, 0.7, GREY)
    block(mb, ix - 4.5, ix + 4.5, -3.8, -2.2, zd + 25, zd + 26, GREY)
    if lod < 2:
        block(mb, ix - 3.2, ix + 3.2, -1.6, -1.2, zd + 27, zd + 30.5, DARK)
        block(mb, ix - 2.4, ix + 2.4, 5, 5.4, zd + 17, zd + 20.5, DARK)
        for x, y, r in ((-9, 62, 0.5), (8, 72, -0.4), (-8, 88, 0.3), (8, 48, 0.2), (12, -60, 1.2), (10, -78, 1.0), (13, -96, 1.3)):   # museum aircraft
            k = MB()
            g = (0.42, 0.44, 0.46)
            k.prism([(-0.9, -6), (0.9, -6), (0.8, 4), (0, 7.5), (-0.8, 4)], 1.2, 2.9, col=g)
            k.prism([(-5.6, -3.2), (5.6, -3.2), (5.6, -1.4), (0.9, 2), (-0.9, 2), (-5.6, -1.4)], 1.9, 2.15, bottom=True, col=g)
            k.prism([(-2.4, -6.6), (2.4, -6.6), (1.6, -4.8), (-1.6, -4.8)], 2.5, 2.7, col=g)
            k.quad((0.08, -6.6, 2.8), (0.08, -3.8, 2.8), (0.08, -5.4, 5.2), (0.08, -6.6, 5.2), col=g)
            k.quad((-0.08, -3.8, 2.8), (-0.08, -6.6, 2.8), (-0.08, -6.6, 5.2), (-0.08, -5.4, 5.2), col=g)
            mb.merge(k, (x, y, zd), r)
    xs = [p[0] for p in P]
    return [((-15, -L / 2, -1), (15, L / 2, zd - 1)), ((min(xs) + 2, -128, zd - 1.1), (max(xs) - 2, 100, zd)), ((-12, 100, zd - 1.1), (12, 131, zd)),
            ((ix - 4, -26, zd), (ix + 4, 18, zd + 16)), ((ix - 1, -4, zd + 16), (ix + 1, -2, zd + 33))]


# ------------------------------------------------------------------------------------------------ fleets
def fleet(rid, name, origin, ships):
    """ships: [(world x, z, heading, builder(mb, lod) -> collision boxes, name, lamps)]"""
    def build(lod):
        b = Build(rid, name, lod, mats(rid))
        for x, z, h, fn, nm, lamps in ships:
            mb = MB()
            boxes = fn(mb, lod)
            at = (x - origin[0], origin[1] - z, 0)
            b.mb['paint'].merge(mb, at, -h)
            if not b.meta:
                continue
            c, s = math.cos(-h), math.sin(-h)
            T = lambda px, py, pz: (at[0] + px * c - py * s, at[1] + px * s + py * c, pz)
            for lo, hi in boxes:
                m = [(p + q) / 2 for p, q in zip(lo, hi)]
                b.meta.obox(T(*m), (math.sin(h), math.cos(h)), (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2, nm)
            for px, py, pz in lamps:
                b.meta.light(T(px, py, pz), '#ffe2b8', size=2.6, kind='lamp', intensity=0.9)
        return b
    return build


def rail(L, B, z, step):
    return [(sx * B / 2, y, z) for y in np.arange(-L * 0.42, L * 0.42, step) for sx in (-1, 1)]


def crane_line(sel):
    """Quay line of a run of cranes: a point on it, its direction and the direction to the water."""
    P = np.array([[c[0], c[1]] for c in sel])
    m = P.mean(0)
    q = P - m
    w, v = np.linalg.eigh(q.T @ q)
    d = v[:, 1] * (1 if v[0, 1] > 0 else -1)      # eastwards
    hd = np.mean([c[2] for c in sel])
    out = np.array([-d[1], d[0]])
    if out @ np.array([math.sin(hd), -math.cos(hd)]) < 0:
        out = -out
    return m, d, out


def alongside(select, at, off, L, B, seed, col, flip=False):
    """A container ship at the berth in front of the cranes that select(x, z) picks; at: metres along the quay (east) from
    their mean, off: how far the quay's edge lies beyond the usual 3.6 m from the rail (tests/sf-waterfront.test.mjs)."""
    sel = [c for c in CRANES if select(c[0], c[1])]
    m, d, out = crane_line(sel)
    if flip:
        d = -d
    c = m + d * at + out * (15.25 + 3.6 + 1.4 + off + B / 2)
    booms = [float((np.array([q[0], q[1]]) - c) @ d) for q in sel]      # (raised ones lean over the ship's side, too)
    h = math.atan2(d[0], -d[1])
    return (float(c[0]), float(c[1]), h, lambda mb, lod: container_ship(mb, L, B, lod, booms, seed, col), 'Konteyner Gemisi', rail(L, B, 15, L / 7))


def oakland():
    blue, green, red, grey = (0.02, 0.05, 0.16), (0.02, 0.12, 0.09), (0.3, 0.03, 0.02), (0.09, 0.1, 0.11)
    s = [alongside(lambda x, z: x < 3300, -20, 0, 366, 48.2, 1, blue),
         alongside(lambda x, z: 4000 < x < 4500 and z < -21000, -10, 4, 300, 40, 2, green),
         alongside(lambda x, z: 4800 < x < 5300 and z < -21600, 110, 9, 335, 42.8, 3, grey),
         alongside(lambda x, z: 4300 < x < 5300 and z > -20000, -130, 4, 294, 32.2, 4, red),
         alongside(lambda x, z: 5500 < x < 5900 and z > -19700, 20, 4, 262, 32.2, 5, blue)]
    c, h, _ = ship_pose('USS Potomac', (0, 1))
    s.append((*c, h, yacht_potomac, 'USS Potomac', rail(50, 7, 5, 12)))
    c, h, _ = ship_pose('Lightship Relief', (0, 1))
    s.append((*c, h, lightship, 'Fener Gemisi Relief', rail(39, 9, 6, 12)))
    return s


def san_francisco():
    out = []
    # the cruise ship lies along the east side of Pier 27 (-2393, -20833) .. (-2434, -20466)
    out.append((-2413.5 + 21.5 * 0.994, -20649.5 + 21.5 * 0.111, math.atan2(41, 367), lambda mb, lod: cruise_ship(mb, 290, 36, lod), 'Yolcu Gemisi', rail(290, 37, 17.5, 16) + rail(200, 37, 30, 16) + rail(200, 36, 41, 16)))
    c, h, _ = ship_pose("SS Jeremiah O'Brien", (0, -1))
    out.append((*c, h, liberty_ship, "SS Jeremiah O'Brien", rail(130, 17, 10, 20)))
    c, h, _ = ship_pose('USS Pampanito', (0, -1))
    out.append((*c, h, submarine, 'USS Pampanito', rail(90, 6, 5, 25)))
    # Hyde Street Pier runs from (-4201, -21034) to (-4363, -21183); berths beside it are estimated
    d = np.array([-162.0, -149.0]); d /= np.linalg.norm(d)
    r = np.array([-d[1], d[0]])
    p0 = np.array([-4205.0, -21037.0])
    h = math.atan2(d[0], -d[1])
    for t, side, fn, nm in ((148, 1, lambda mb, lod: square_rigger(mb, lod), 'Balclutha'),
                            (120, -1, steam_ferry, 'Eureka'),
                            (70, 1, lambda mb, lod: square_rigger(mb, lod, 47.5, 11.0, ((14, 31), (0, 32), (-14, 31)), WHITE, False, 9), 'C. A. Thayer')):
        w = {'Balclutha': 5.9, 'Eureka': 11.9, 'C. A. Thayer': 5.5}[nm] + 9.5
        c = p0 + d * t + r * side * w
        out.append((float(c[0]), float(c[1]), h, fn, nm, []))
    c, h, L = ship_pose('Alma', (0, -1))
    out.append((*c, h, lambda mb, lod, L=L: boat(mb, 0, 0, 0, 18.0, 0, 6, lod, 2) or [((-3, -9, -1), (3, 9, 3))], 'Alma', []))
    c, h, L = ship_pose('Santa Rosa', (1, 0))
    out.append((*c, h, lambda mb, lod, L=L: party_boat(mb, lod, L * 0.96, 12.0, 3), 'Santa Rosa', rail(60, 11, 9, 8)))
    c, h, L = ship_pose('San Francisco Belle', (1, 0))
    out.append((*c, h, lambda mb, lod, L=L: party_boat(mb, lod, L * 0.9, 15.0, 3, True), 'San Francisco Belle', rail(75, 14, 9, 8)))
    return out


def alameda():
    c, h, _ = ship_pose('USS Hornet (CV 12)', (1, 0))
    return [(*c, h, hornet, 'USS Hornet', rail(240, 34, 18, 34)),
            (6190.0, -17427.0, math.pi / 2, reserve_ship, 'Yedek Filo Gemisi', rail(200, 30, 15, 30)),
            (6205.0, -17207.0, -math.pi / 2, reserve_ship, 'Yedek Filo Gemisi', rail(200, 30, 15, 30))]


# ------------------------------------------------------------------------------------------------ Hunters Point crane
CRANE_AT, CRANE_H = (1130.2, -11202.8), math.radians(35.6)   # (the bridge's direction and its 52 m width: from the old 172 x 211 m box)


def hunters_crane(lod):
    """Local frame: +Y along the bridge (north-east), X across it; z = 0 is the pier."""
    ft = 0.3048
    b = Build('hunters_crane', 'Hunters Point Vinci', lod, {**mats('hunters_crane'), 'warn': material('hunters_crane_warn_emit', color=(0.6, 0.02, 0.01), emissive=(1.0, 0.05, 0.02), emissive_strength=5.0)})
    mb = b.mb['paint']
    tan, rust, pale = (0.40, 0.33, 0.24), (0.3, 0.19, 0.12), (0.6, 0.5, 0.38)
    half, top, leg, lw = 365 * ft, 182 * ft, 167.6 * ft, 19 * ft
    xs = (-22.0, 22.0)      # centre planes of the two box trusses (each 8 m wide)
    k = 1.0 if lod < 2 else 1.6
    # drawing: panel points of one half (feet from the centre) and the depth of the truss there
    pts = [(0, 34), (34, 34), (64, 34), (94, 34), (121, 38), (148.6, 45), (186.6, 45), (216, 38), (246, 36), (276, 35), (306, 34.4), (336, 34)]
    prof = [(s * f * ft, d * ft) for s in (-1, 1) for f, d in pts if f or s > 0]
    prof.sort()
    for x in xs:
        for side in ((-3.6, 3.6) if lod == 0 else (0,)):
            X = x + side
            w = 1.1 * k if lod == 0 else 2.2 * k
            mb.beam((X, -half, top - 0.6), (X, half, top - 0.6), w, 1.5 * k, col=tan)
            for (y0, d0), (y1, d1) in zip(prof[:-1], prof[1:]):
                mb.beam((X, y0, top - d0 + 0.6), (X, y1, top - d1 + 0.6), w, 1.3 * k, caps=False, col=tan)
                if lod < 2:
                    up = abs(y1) > abs(y0)
                    a, c = ((y0, top - 1), (y1, top - d1 + 1)) if up else ((y1, top - 1), (y0, top - d0 + 1))
                    mb.beam((X, *a), (X, *c), 0.55, 0.55, caps=False, col=rust)
            for y, d in prof if lod < 2 else []:
                mb.beam((X, y, top - d + 0.5), (X, y, top - 0.5), 0.6, 0.6, caps=False, col=tan)
            for s in (-1, 1):
                mb.beam((X, s * 336 * ft, top - 34 * ft + 0.6), (X, s * half, top - 0.8), w, 1.3, col=tan)
        if lod == 0:   # lacing between the two faces of a box truss
            for (y0, d0), (y1, _) in zip(prof[:-1], prof[1:]):
                mb.beam((x - 3.6, y0, top - 0.6), (x + 3.6, y1, top - 0.6), 0.4, 0.4, caps=False, col=rust)
                mb.beam((x - 3.6, y0, top - d0 + 0.6), (x + 3.6, y0, top - d0 + 0.6), 0.5, 0.5, caps=False, col=rust)
        for s in (-1, 1):   # towers on the pier's two edges
            cy, z0, z1 = s * leg, 16 * ft, top - 45 * ft
            for sx in (-4.4, 4.4):
                for sy in (-lw, lw):
                    mb.beam((x + sx, cy + sy, z0), (x + sx, cy + sy, z1), 0.95 * k, 0.95 * k, caps=False, col=tan)
            for c0, c1 in ((-lw - 1, -lw + 1), (lw - 1, lw + 1)) if lod < 2 else ((-lw - 1, lw + 1),):
                block(mb, x - 6, x + 6, cy + c0 - 0.8, cy + c1 + 0.8, -2.5, z0, rust)
            n = 4
            for i in range(n if lod < 2 else 2):
                za, zb = z0 + (z1 - z0) * i / (n if lod < 2 else 2), z0 + (z1 - z0) * (i + 1) / (n if lod < 2 else 2)
                for sx in (-4.4, 4.4) if lod == 0 else (0,):
                    mb.beam((x + sx, cy - lw, za), (x + sx, cy, zb), 0.5 * k, 0.5 * k, caps=False, col=rust)
                    mb.beam((x + sx, cy + lw, za), (x + sx, cy, zb), 0.5 * k, 0.5 * k, caps=False, col=rust)
                    mb.beam((x + sx, cy - lw, zb), (x + sx, cy + lw, zb), 0.6 * k, 0.6 * k, caps=False, col=tan)
                if lod < 2:
                    for sy in (-lw, lw):
                        mb.beam((x - 4.4, cy + sy, za), (x + 4.4, cy + sy, zb), 0.45, 0.45, caps=False, col=rust)
                        mb.beam((x - 4.4, cy + sy, zb), (x + 4.4, cy + sy, zb), 0.5, 0.5, caps=False, col=tan)
    for s in (-1, 1):       # end frames join the two trusses
        for dz in (0.8, 9.0) if lod < 2 else (0.8,):
            y = s * (half - (0 if dz < 1 else 27 * ft))
            mb.beam((xs[0], y, top - dz), (xs[1], y, top - dz), 1.6 * k, 1.6 * k, col=tan)
    for s in (-1, 1):
        for z in (top - 45 * ft + 1, top - 1) if lod < 2 else (top - 1,):
            mb.beam((xs[0], s * leg, z), (xs[1], s * leg, z), 1.3, 1.3, col=tan)
    # missile test frame (1967) over the south towers: two leaning lattice columns and a cross beam, white and orange
    ht, cy = 139.5 - 4.0, -leg
    for sx in (-1, 1):
        for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)) if lod < 2 else ((0, 0),):
            q = 2.6 if lod < 2 else 0
            mb.beam((sx * 22 + a * q, cy + c * (lw if lod < 2 else 0), top), (sx * 8.5 + a * q * 0.8, cy + c * 2.6, ht), 0.8 * k * (3 if lod == 2 else 1), 0.8 * k, caps=False, col=pale)
        for i in range(9 if lod < 2 else 0):
            t0, t1 = i / 9, (i + 1) / 9
            Y = lambda t, c: cy + c * (lw + (2.6 - lw) * t)
            XX = lambda t, a: sx * (22 - 13.5 * t) + a * 2.6
            Z = lambda t: top + (ht - top) * t
            cc = ORANGE if i % 3 == 0 else pale
            for a in (-1, 1):
                mb.beam((XX(t0, a), Y(t0, -1), Z(t0)), (XX(t1, a), Y(t1, 1), Z(t1)), 0.45, 0.45, caps=False, col=cc)
                mb.beam((XX(t1, a), Y(t1, -1), Z(t1)), (XX(t1, a), Y(t1, 1), Z(t1)), 0.4, 0.4, caps=False, col=cc)
            for c in (-1, 1):
                mb.beam((XX(t0, -1), Y(t0, c), Z(t0)), (XX(t1, 1), Y(t1, c), Z(t1)), 0.4, 0.4, caps=False, col=cc)
    block(mb, -13, 13, cy - 3, cy + 3, ht - 4, ht, ORANGE)
    b.mb['warn'].box((-0.5, cy - 0.5, ht), (0.5, cy + 0.5, ht + 0.8))
    if b.meta:
        m, nm = b.meta, 'Hunters Point Vinci'
        for x in xs:
            m.box((x - 4.4, -half, top - 10.4), (x + 4.4, half, top), nm)
            for s in (-1, 1):
                m.box((x - 5, s * leg - lw, -2), (x + 5, s * leg + lw, top - 9), nm)
            m.capsule((x, cy, top), (math.copysign(8.5, x), cy, ht), 4.0, nm)
        for s in (-1, 1):
            m.box((xs[0], s * half - 1, top - 10), (xs[1], s * half + 1, top), nm)
        m.box((-13, cy - 3, ht - 4), (13, cy + 3, ht), nm)
        m.light((0, cy, ht + 1.4), '#ff2a14', size=5.0, period=2.0)
        for s in (-1, 1):
            m.light((0, s * half, top + 0.6), '#ff2a14', size=3.0)
    return b


# ------------------------------------------------------------------------------------------------ main
def pieces(r, cell=1200, most=1100):
    """A region's docks and boats in groups that lie together (its detail level follows the distance to its box): cells of
    1.2 km that touch; more than `most` boats are cut from west to east. Groups of a few boats are left out."""
    mid = lambda it: ((it[0] + it[2]) / 2, (it[1] + it[3]) / 2)
    key = lambda x, z: (math.floor(x / cell), math.floor(z / cell))
    left = {key(*mid(d)) for d in r['docks']} | {key(b[0], b[1]) for b in r['boats']}
    out = []
    while left:
        stack, group = [min(left)], set()
        while stack:
            q = stack.pop()
            if q in left:
                left.discard(q)
                group.add(q)
                stack += [(q[0] + i, q[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1)]
        dd = [d for d in r['docks'] if key(*mid(d)) in group]
        bb = sorted(b for b in r['boats'] if key(b[0], b[1]) in group)
        if len(dd) + len(bb) < 12:
            continue
        n = max(1, math.ceil(len(bb) / most))
        cuts = [-1e9] + [bb[len(bb) * k // n][0] for k in range(1, n)] + [1e9]
        for lo, hi in zip(cuts[:-1], cuts[1:]):
            out.append(([d for d in dd if lo <= mid(d)[0] < hi], [b for b in bb if lo <= b[0] < hi]))
    return out


def jobs():
    J = {}
    for rid, r in W['regions'].items():
        for k, (dd, bb) in enumerate(G := pieces(r)):
            X, Z = [b[0] for b in bb] + [d[0] for d in dd], [b[1] for b in bb] + [d[1] for d in dd]
            o = (round((min(X) + max(X)) / 2), round((min(Z) + max(Z)) / 2))
            lid = rid if len(G) == 1 else f'{rid}_{k + 1}'
            J[lid] = lambda lid=lid, dd=dd, bb=bb, o=o: export_landmark(lid, 'Marina', region(lid, dd, bb, o), o, 0.0, [(0, 0)], dists=(700, 2600), extra={'base': 'absolute', 'shadows': False})
    if 'piers' in W:
        J['sf_piers'] = lambda: export_landmark('sf_piers', 'Embarcadero İskeleleri', piers((-2600, -19000)), (-2600, -19000), 0.0, [(0, 0)], dists=(900, 4000), extra={'base': 'absolute'})
    J['sf_ships'] = lambda: export_landmark('sf_ships', 'San Francisco Rıhtım Gemileri', fleet('sf_ships', 'Gemi', (-3000, -20600), san_francisco()), (-3000, -20600), 0.0, [(0, 0)], dists=(1500, 6000), extra={'base': 'absolute'})
    J['oakland_ships'] = lambda: export_landmark('oakland_ships', 'Oakland Limanı Gemileri', fleet('oakland_ships', 'Gemi', (4800, -20500), oakland()), (4800, -20500), 0.0, [(0, 0)], dists=(900, 5000), extra={'base': 'absolute'})
    J['alameda_ships'] = lambda: export_landmark('alameda_ships', 'USS Hornet', fleet('alameda_ships', 'USS Hornet', (6200, -17250), alameda()), (6200, -17250), 0.0, [(0, 0)], dists=(1800, 7000), extra={'base': 'absolute'})
    J['hunters_crane'] = lambda: export_landmark('hunters_crane', 'Hunters Point Vinci', hunters_crane, CRANE_AT, CRANE_H, [(x, s * 51.1) for x in (-22, 22) for s in (-1, 1)], dists=(1500, 6000), extra={'base': 'terrain', 'minY': 1.0})
    return J


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = args[args.index('--only') + 1].split(',') if '--only' in args else None
    for lid, fn in jobs().items():
        if only is None or any(lid.startswith(o) for o in only):
            reset_scene()
            fn()
