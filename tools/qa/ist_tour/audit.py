"""İstanbul's best known buildings (yapilar.json) against the shipped model: is there a landmark model on the spot, or
which generic building, how high, and how high does OpenStreetMap say it is?

  python tools/qa/ist_tour/audit.py --names <named features.json> [--out .cache/denetim/tablo.json] [--poses poses.json]

--names: [[osm id, tags, [[x, z], ...]], ...] in local metres (written from the OSM extract). Needs meshoptimizer (city_tile.py).
"""
import argparse
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from shapely.geometry import MultiPoint, Point, Polygon

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'tools/geo'))
from city_tile import read_tile  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--names', required=True)
ap.add_argument('--out', default=str(ROOT / '.cache/denetim/tablo.json'))
ap.add_argument('--poses', default='')
a = ap.parse_args()
sites = json.load(open(ROOT / 'tools/qa/ist_tour/yapilar.json'))['yapilar']
feats = [f for f in json.load(open(a.names)) if any(k in f[1] for k in ('name', 'name:tr', 'old_name', 'alt_name'))]
index = json.load(open(ROOT / 'assets/ist/landmarks/index.json'))['landmarks']
zones = {k: [Polygon(z).buffer(0) for z in v['zones']] for k, v in json.load(open(ROOT / 'data/ist/landmarks-exclude.json'))['landmarks'].items()}
layers = {l['index']: l['name'] for l in json.load(open(ROOT / 'assets/ist/city/atlas/atlas.json'))['layers']}
tiles = {}


def buildings(x, z, r):
    """Generic L0 buildings with an anchor within r of (x, z): (distance, height, w, d, wall layer, roof layer, x, z)."""
    out = []
    # (L0 tiles are 1 km squares numbered in steps of 500 m: even ids only)
    for i in range(2 * math.floor((x - r) / 1000), 2 * math.floor((x + r) / 1000) + 1, 2):
        for j in range(2 * math.floor((z - r) / 1000), 2 * math.floor((z + r) / 1000) + 1, 2):
            p = ROOT / f'assets/ist/city/l0/{i}_{j}.glb'
            if not p.exists():
                continue
            if (i, j) not in tiles:
                t = read_tile(str(p))
                u, g = np.unique(np.round(t['A'] * 20).astype(np.int64), axis=0, return_inverse=True)
                tiles[i, j] = (t, u / 20 + np.array(t['center']), g.reshape(-1))
            t, u, g = tiles[i, j]
            for k in np.nonzero(np.hypot(u[:, 0] - x, u[:, 1] - z) < r)[0]:
                v = g == k
                q, up = t['P'][v], t['N'][v][:, 1] > 0.5
                L = t['L'][v][:, 0]
                out.append((float(np.hypot(*(u[k] - (x, z)))), float(q[:, 1].max()), float(np.ptp(q[:, 0])), float(np.ptp(q[:, 2])),
                            layers.get(Counter(L[~up].tolist()).most_common(1)[0][0]) if (~up).any() else '-',
                            layers.get(Counter(L[up].tolist()).most_common(1)[0][0]) if up.any() else '-', float(u[k, 0]), float(u[k, 1])))
    return sorted(out)


rows = []
for name, rx, *box in sites:
    r = re.compile(rx)
    hit = [f for f in feats if any(r.search(f[1].get(k, '')) for k in ('name', 'name:tr', 'old_name', 'alt_name'))
           and not any(k in f[1] for k in ('highway', 'public_transport')) and f[1].get('railway') not in ('stop', 'halt', 'tram_stop', 'subway_entrance')]
    if box:
        x0, z0, x1, z1 = box[0]
        hit = [f for f in hit if x0 < f[2][0][0] < x1 and z0 < f[2][0][1] < z1]
    if not hit:
        rows.append({'ad': name, 'osm': None})
        continue

    def area(f):
        return Polygon(f[2]).area if len(f[2]) > 3 else 0
    hit.sort(key=lambda f: (('building' in f[1]) * 2 + (len(f[2]) > 3), area(f)), reverse=True)
    f = hit[0]
    c = MultiPoint(f[2]).convex_hull.centroid if len(f[2]) > 1 else Point(f[2][0])
    P = np.array(f[2])
    w = float(max(np.ptp(P[:, 0]), np.ptp(P[:, 1]))) if len(P) > 1 else 0
    lm = [k for k, zs in zones.items() if any(q.distance(c) < 5 or (len(P) > 3 and q.intersects(Polygon(P).buffer(0)) and q.intersection(Polygon(P).buffer(0)).area > 0.3 * q.area) for q in zs)]
    lm = [k for k in lm if any(m['id'] == k for m in index)]
    near = buildings(c.x, c.y, max(30, min(w / 2, 150)))
    t = f[1]
    rows.append({'ad': name, 'osm': f[0], 'osmAd': t.get('name'), 'x': round(c.x), 'z': round(c.y), 'boy': round(w), 'alan': round(area(f)),
                 'h': t.get('height'), 'kat': t.get('building:levels'), 'tur': t.get('building') or t.get('leisure') or t.get('historic') or t.get('tourism'),
                 'model': lm, 'genel': [[round(v, 1) if isinstance(v, float) else v for v in b] for b in near[:3]], 'genelSay': len(near)})
json.dump(rows, open(a.out, 'w'), ensure_ascii=False, indent=1)
for r in rows:
    if not r['osm']:
        print(f"{r['ad']:38s} OSM'de ad yok")
        continue
    g = r['genel'][0] if r['genel'] else None
    print(f"{r['ad'][:36]:36s} {r['osm']:12s} {str(r['osmAd'])[:26]:26s} {r['x']:6d} {r['z']:6d} {r['boy']:4d} m h={r['h'] or '-':>5} kat={r['kat'] or '-':>3} "
          f"{','.join(r['model']) or ('genel h %.0f %s/%s (%d)' % (g[1], g[4], g[5], r['genelSay']) if g else 'BOŞ')}")
if a.poses:
    sys.path.insert(0, str(ROOT / 'tools/mapexp'))
    from regions import to_lonlat
    poses = []
    for k, r in enumerate(rows):
        if not r['osm']:
            continue
        d = max(150, min(1.6 * r['boy'], 600))
        px, pz = r['x'] + 0.45 * d, r['z'] + 0.85 * d   # from the south-south-east: the sun side at the tour's hour
        la, lo = to_lonlat(px, pz), to_lonlat(r['x'], r['z'])
        slug = re.sub(r'[^a-z0-9]+', '_', r['ad'].lower().translate(str.maketrans('çğıöşüâî', 'cgiosuai')).replace('i̇', 'i')).strip('_')[:28]
        poses.append({'id': f'yy{k + 1:03d}_{slug}', 'group': 'yuz', 'cam': [round(la[0], 6), round(la[1], 6), round(0.42 * d)],
                      'look': [round(lo[0], 6), round(lo[1], 6), 0], 'fov': 45})
    json.dump({'poses': poses}, open(a.poses, 'w'), ensure_ascii=False, indent=1)
