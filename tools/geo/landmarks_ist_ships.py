"""Where the ships of İstanbul lie: writes blender/landmarks_ist/layout_ships.json for blender/landmarks_ist/ships.py.

The list below says what lies where (ferry piers, anchorages and marinas from OpenStreetMap; which ship lies there at
a given hour is invented). Each request is then placed on open water with the coast distance of the ground overlays
(assets/ist/daylight/<region>.png, B channel; build_overlay.py) so that no hull touches a shore, a pier or another ship:
  'm' moored: alongside, as near to the wanted point as the quay allows      'u' under way (see below)
  'd' at anchor, all heads into the north-east wind                           's' n small craft scattered in a bay or marina
UNDER WAY: these models stand still. A ship under way with a frozen wake beside the sailing ships of src/world-sf/ships.js
(nine of them on its lanes) looked wrong, so 'u' requests only keep their place free and are not written.
Usage: .cache/venv/bin/python tools/geo/landmarks_ist_ships.py
"""
import json
import math
import os
import random
from functools import lru_cache

import numpy as np
from PIL import Image
from shapely.geometry import Polygon
from shapely.strtree import STRtree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
REGIONS = ('core', 'kadikoy', 'ltba', 'bati', 'levent', 'kuzey', 'anadolu')
PIER = 14           # ground class (build_overlay.py)
# length, beam (m): vapur = Paşabahçe (73.99 x 13.71, tr.wikipedia), the others are typical sizes of their kind (estimates)
SIZE = {'vapur': (74.0, 13.7), 'motor': (38.0, 8.5), 'arabali': (80.0, 18.0), 'deniz_otobusu': (39.0, 10.5), 'tanker': (182.0, 32.0),
        'dokme': (190.0, 32.0), 'konteyner': (210.0, 32.0), 'koster': (92.0, 14.5), 'kruvaziyer': (294.0, 32.2), 'romorkor': (28.0, 10.0),
        'balikci': (24.0, 7.5), 'yat': (14.0, 4.2), 'yelkenli': (12.5, 3.8), 'kayik': (7.0, 2.4)}
SHIPS = {
    # id: (name on the map, ships)
    'gemi_bogaz': ('Boğaz vapur hattı', [
        ('u', 'vapur', 1500, 250, 68), ('u', 'vapur', 3300, -480, 128), ('u', 'vapur', 1650, 1750, 152), ('u', 'vapur', 4400, -1350, 48),
        ('u', 'motor', 2350, -350, 285), ('u', 'motor', 2430, -1330, 312), ('u', 'motor', 2750, 60, 95), ('u', 'motor', 1950, -620, 118),
        ('u', 'tanker', 2230, 1160, 18), ('u', 'balikci', 3300, -1500, 205), ('u', 'romorkor', 2620, 1250, 8),
        ('m', 'vapur', 2600, -1640), ('m', 'vapur', 2750, -1775), ('m', 'motor', 2780, -1800), ('m', 'vapur', 3420, -370), ('m', 'motor', 3330, -300),
        ('m', 'vapur', 1590, -870), ('m', 'motor', 1655, -950), ('m', 'motor', 1700, -1130), ('m', 'motor', 4272, -2500), ('m', 'arabali', 3020, 1560)]),
    'gemi_halic': ('Eminönü ve Karaköy iskeleleri', [
        ('m', 'vapur', 15, 838), ('m', 'vapur', 105, 885), ('m', 'vapur', 205, 925), ('m', 'motor', -72, 802), ('m', 'motor', -300, 755),
        ('m', 'vapur', 238, 455), ('m', 'motor', -61, 428), ('m', 'motor', -150, 420), ('m', 'motor', 330, 330), ('u', 'vapur', 760, 700, 75),
        ('u', 'motor', 420, 620, 262), ('u', 'motor', -900, 180, 300), ('u', 'kayik', -520, 420, 80), ('s', 'kayik', -1250, 60, 160, 12), ('s', 'yat', -2100, -950, 150, 10)]),
    'gemi_kadikoy': ('Kadıköy iskeleleri', [
        ('m', 'vapur', 4073, 3665), ('m', 'vapur', 4150, 3515), ('m', 'motor', 3985, 3714), ('m', 'deniz_otobusu', 3842, 3752), ('m', 'motor', 4263, 3432),
        ('u', 'vapur', 3150, 3300, 318), ('u', 'vapur', 3330, 4150, 78), ('u', 'motor', 2450, 2700, 20), ('m', 'konteyner', 3330, 2790), ('m', 'koster', 3560, 2850),
        ('m', 'romorkor', 3640, 3080), ('s', 'yelkenli', 3250, 5000, 420, 9)]),
    'gemi_galataport': ('Galataport', [('m', 'kruvaziyer', 1010, -250)]),
    'gemi_hisar': ('Bebek koyu', [
        ('u', 'dokme', 6560, -5700, 14), ('u', 'vapur', 5620, -3450, 200), ('u', 'motor', 7050, -7550, 190), ('u', 'vapur', 7100, -8650, 6), ('u', 'balikci', 6450, -4350, 30),
        ('s', 'yat', 5930, -5730, 170, 16), ('s', 'yelkenli', 6010, -5480, 130, 7), ('s', 'kayik', 7420, -6350, 70, 6)]),
    'gemi_kuzey': ('Tarabya ve Beykoz açıkları', [
        ('u', 'konteyner', 8300, -11500, 352), ('u', 'vapur', 8000, -9900, 160), ('u', 'koster', 7500, -14300, 200), ('u', 'balikci', 8900, -17100, 40),
        ('s', 'yat', 6830, -9780, 190, 14), ('s', 'yat', 6640, -12640, 160, 16), ('s', 'balikci', 7050, -15250, 260, 8), ('d', 'koster', 9200, -10300)]),
    'gemi_demir_dogu': ('Ahırkapı demir yeri', [
        ('d', 'tanker', -2300, 5600), ('d', 'dokme', -900, 6500), ('d', 'koster', -350, 5250), ('d', 'dokme', -3300, 6900), ('d', 'konteyner', 650, 6900),
        ('d', 'koster', -1750, 4650), ('d', 'koster', 900, 5200), ('u', 'tanker', 1350, 3900, 28), ('u', 'deniz_otobusu', -1300, 3700, 200), ('u', 'balikci', -2700, 4400, 300)]),
    'gemi_demir_bati': ('Zeytinburnu demir yeri', [
        ('d', 'dokme', -5200, 7300), ('d', 'tanker', -6700, 8300), ('d', 'koster', -5900, 6600), ('d', 'koster', -7300, 7300), ('d', 'dokme', -8300, 9000),
        ('d', 'koster', -4300, 6300), ('d', 'tanker', -4600, 8900), ('m', 'deniz_otobusu', -7960, 6040)]),
    'gemi_atakoy': ('Ataköy marina', [('s', 'yat', -7870, 6170, 190, 26), ('s', 'yelkenli', -7800, 6230, 210, 14)]),
    'gemi_kalamis': ('Kalamış marina', [('s', 'yelkenli', 5500, 5330, 260, 30), ('s', 'yat', 5480, 5400, 260, 18)]),
}


# highest point over the water (m): masts; ships.py checks it, tests/ist-ships.test.mjs keeps low mission legs clear of it
TOP = {'vapur': 19, 'motor': 11, 'arabali': 19, 'deniz_otobusu': 12, 'tanker': 36, 'dokme': 36, 'konteyner': 40, 'koster': 26, 'kruvaziyer': 52,
       'romorkor': 14, 'balikci': 11, 'yat': 5, 'yelkenli': 21, 'kayik': 2}


@lru_cache(None)
def region(n):
    p = os.path.join(ROOT, 'assets', 'ist', 'daylight', n)
    j = json.load(open(p + '.json'))
    a = np.asarray(Image.open(p + '.png'))
    c = (a[:, :, 2].astype(np.float32) - 128) / 4
    c[a[:, :, 0] == PIER] = 1.0
    return j['x0'], j['z0'], j['res'], c


def coast(P):
    """Signed distance to the shore at the points P (m, > 0 land; -30 where no overlay reaches: open sea)."""
    P = np.asarray(P, float)
    out = np.full(len(P), np.nan)
    for n in REGIONS:
        x0, z0, r, c = region(n)
        u, v = ((P[:, 0] - x0) / r).astype(int), ((P[:, 1] - z0) / r).astype(int)
        if u.min() >= 0 and v.min() >= 0 and u.max() < c.shape[1] and v.max() < c.shape[0] and np.isnan(out).all():
            return c[v, u]
        ok = np.isnan(out) & (u >= 0) & (v >= 0) & (u < c.shape[1]) & (v < c.shape[0])
        out[ok] = c[v[ok], u[ok]]
    return np.where(np.isnan(out), -30.0, out)


def hull(kind, x, z, hdg, grow=0.0):
    """Outline (world x, z) of a ship: a rectangle with a pointed bow."""
    L, B = SIZE[kind]
    h, b, a = L / 2 + grow, B / 2 + grow, math.radians(hdg)
    f, r = np.array([math.sin(a), -math.cos(a)]), np.array([math.cos(a), math.sin(a)])
    return [tuple(np.array([x, z]) + f * u * h + r * w * b) for u, w in ((-1, -1), (-1, 1), (0, 1), (0.55, 1), (1, 0), (0.55, -1), (0, -1))]


def dense(P, step=4.0):
    out = []
    for p, q in zip(P, P[1:] + P[:1]):
        n = max(1, int(math.dist(p, q) / step))
        out += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return out


bad = []            # requests that do not fit
placed = []         # shapely polygons of everything placed so far


def free(kind, x, z, hdg, gap):
    q = Polygon(hull(kind, x, z, hdg, gap))
    return not any(q.intersects(p) for p in placed if p.distance(q) < 1)


def put(kind, x, z, hdg, wake):
    placed.append(Polygon(hull(kind, x, z, hdg)))
    return [kind, round(float(x), 1), round(float(z), 1), round(float(hdg) % 360, 1), int(wake)]


def moor(kind, x, z):
    best = None
    reach = 170 if SIZE[kind][0] < 100 else 330
    for step, rad, hs in ((14, reach, range(0, 360, 15)), (3, 15, None)):
        cx, cz, ch = (x, z, None) if hs is not None else best[1:4]
        for h in hs if hs is not None else np.arange(ch - 12, ch + 12.1, 3):
            H = np.array(dense(hull(kind, 0, 0, h)))
            for dx in np.arange(-rad, rad + 1, step):
                for dz in np.arange(-rad, rad + 1, step):
                    px, pz = cx + dx, cz + dz
                    c = coast(H + (px, pz))
                    if c.max() > -1.6:
                        continue
                    side = np.sort(-c)[:max(3, len(c) // 3)].mean()        # the side at the quay
                    cost = math.hypot(px - x, pz - z) + 7 * side
                    if (best is None or cost < best[0]) and free(kind, px, pz, h, 2.5):
                        best = (cost, px, pz, h)
        if best is None:
            bad.append(f'no berth for {kind} at {x}, {z}')
            return x, z, 0
    return best[1:]


def main():
    rnd, out = random.Random(29), {}
    for cid, (name, req) in SHIPS.items():
        ships = []
        for r in req:
            mode, kind, x, z = r[:4]
            if mode == 'm':
                ships.append(put(kind, *moor(kind, x, z), False))
            elif mode in 'ud':
                h = r[4] if mode == 'u' else 48 + rnd.uniform(-9, 9)
                c = coast(dense(hull(kind, x, z, h))).max()
                if c > (-12 if SIZE[kind][0] < 100 else -25) or not free(kind, x, z, h, 15):
                    bad.append(f'{cid}: {kind} at {x}, {z} is {-c:.0f} m from the shore or in the way of another ship')
                ships.append(put(kind, x, z, h, mode == 'u'))
            else:
                R, n, got = r[4], r[5], 0
                h0 = rnd.uniform(0, 360)
                for _ in range(6000):
                    a, d = rnd.uniform(0, 2 * math.pi), R * math.sqrt(rnd.random())
                    px, pz, h = x + d * math.cos(a), z + d * math.sin(a), h0 + rnd.uniform(-14, 14)
                    if coast(dense(hull(kind, px, pz, h), 3)).max() < -3 and free(kind, px, pz, h, 3):
                        ships.append(put(kind, px, pz, h, False))
                        got += 1
                        if got == n:
                            break
                if got < n * 0.6:
                    bad.append(f'{cid}: only {got} of {n} {kind} fit at {x}, {z}')
        ships = [s for s in ships if not s[4]]      # (under way: src/world-sf/ships.js sails them, see UNDER WAY above)
        xs, zs = [s[1] for s in ships], [s[2] for s in ships]
        o = {'x': round((min(xs) + max(xs)) / 2, 1), 'z': round((min(zs) + max(zs)) / 2, 1)}
        out[cid] = {'name': name, 'origin': o, 'ships': ships}
        print(f'{cid:18s} {len(ships):3d} ships, {max(xs) - min(xs):.0f} x {max(zs) - min(zs):.0f} m')
    if bad:
        raise SystemExit('\n'.join(bad))
    json.dump({'source': 'tools/geo/landmarks_ist_ships.py', 'size': SIZE, 'top': TOP, 'sites': out},
              open(os.path.join(ROOT, 'blender', 'landmarks_ist', 'layout_ships.json'), 'w'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
