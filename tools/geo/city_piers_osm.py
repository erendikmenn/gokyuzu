"""San Francisco's finger piers: sheds for the city tiles, decks and bulkhead fronts for the waterfront model.

A pier shed was one of the city pipeline's boxes with house windows, standing on terrain that slopes into the bay. This
takes the outlines of the buildings that stand over the water (OpenStreetMap, (c) contributors, ODbL) and writes
  tools/geo/city_sheds_sf.json          the sheds, in the format of city_towers_sf.json (facade layer pier_shed)
  data/sf/cache/piers.json              deck polygons with their height and the street ends of the piers (waterfront_layout.mjs)
Heights are those of the boxes they replace. The roof monitors and the bulkhead fronts are typical ones, not surveys.

  node tools/geo/shore_raster.mjs -7000 -21900 400 -14500 3 data/sf/cache/shore.bin
  node tools/geo/city_patch.mjs --map sf --dump data/sf/cache/boxes.json        (of the unpatched tiles)
  python tools/geo/city_piers_osm.py data/sf/cache/boxes.json
"""
import json
import math
import os
import pickle
import re
import sys

import numpy as np
from shapely.geometry import Point, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
CACHE = os.path.join(ROOT, 'data', 'sf', 'cache')
X0, Z0, X1, Z1, STEP = -7000, -21900, 400, -14500, 3
SKIP = {'Pier 39'}            # its own landmark (blender/landmarks/sites.py)
RED = {288387751, 288387752, 288387753}                  # Fort Mason's piers: red roofs
OTHER = {'Palace of Fine Arts', 'Center Anchorage', 'San Francisco Ferry Building'}      # stand in water, are no sheds
TINTS = [(0.86, 0.82, 0.72), (0.8, 0.8, 0.78), (0.9, 0.86, 0.76), (0.76, 0.78, 0.78)]


def main(dump):
    nx, nz = (X1 - X0) // STEP + 1, (Z1 - Z0) // STEP + 1
    H = np.fromfile(os.path.join(CACHE, 'shore.bin'), np.float32).reshape(nz, nx)

    def ground(x, z):          # NaN over water
        c, r = round((x - X0) / STEP), round((z - Z0) / STEP)
        return H[r, c] if 0 <= c < nx and 0 <= r < nz else 0.0

    def rim(g, off, step=6.0):
        ring = g.buffer(off, join_style=2).exterior
        return [ground(*ring.interpolate(s).coords[0]) for s in np.arange(0, ring.length, step)]
    wf = json.load(open(os.path.join(CACHE, 'waterfront_osm.json')))
    p39 = unary_union([Polygon(p['pts']).buffer(0) for p in wf['piers'] if p['name'] in SKIP and len(p['pts']) > 3]).buffer(8)
    sheds = []
    for oid, tags, pts in pickle.load(open(os.path.join(CACHE, 'osm_buildings.pkl'), 'rb')):
        if 'building:part' in tags or tags.get('building') in ('ship', 'no') or len(pts) < 4 or not (X0 < pts[0][0] < X1 and Z0 < pts[0][1] < Z1):
            continue
        g = Polygon(pts).buffer(0)
        if g.is_empty or not isinstance(g, Polygon) or g.area < 500 or p39.contains(g.centroid):
            continue
        far = np.isnan(rim(g, 22))
        if os.environ.get('SHOW') and g.area > 1500 and far.mean() > 0.2:
            print(f"{tags.get('name', oid)!s:30.30s} {g.centroid.x:7.0f} {g.centroid.y:7.0f} {g.area:7.0f} m2  water at 10 / 22 m: {np.mean(np.isnan(rim(g, 10))):.2f} {far.mean():.2f}")
        named = re.match(r'(Pier|Shed) ', tags.get('name', ''))
        if (far.mean() >= (0.28 if named else 0.45)) and tags.get('name') not in OTHER:
            sheds.append((oid, tags, g.simplify(0.3)))
    boxes = [b for b in json.load(open(dump)) if X0 < b['x'] < X1 and Z0 < b['z'] < Z1]
    out = []
    for oid, tags, g in sheds:
        near = g.buffer(1)
        x0, z0, x1, z1 = near.bounds
        old = [b for b in boxes if x0 < b['x'] < x1 and z0 < b['z'] < z1 and b['h'] < 45 and near.contains(Point(b['x'], b['z']))]
        if not old:
            continue
        big = max(old, key=lambda b: b['w'] * b['d'])
        h = round(min(max(big['h'], 6), 16), 1)
        cx, cz = round(g.centroid.x, 2), round(g.centroid.y, 2)
        ring = lambda q: [[round(a - cx, 2), round(b - cz, 2)] for a, b in list(orient(q, 1.0).exterior.coords)[:-1]]
        t = TINTS[oid % len(TINTS)]
        parts = [dict(r=ring(g), z0=0, z1=h, s='pier_shed', t=t)]
        r = list(g.minimum_rotated_rectangle.exterior.coords)
        a, b = math.dist(r[0], r[1]), math.dist(r[1], r[2])
        if g.area > 1500 and max(a, b) > 1.8 * min(a, b):       # the clerestory along the ridge
            w, l = min(a, b), max(a, b)
            c = g.minimum_rotated_rectangle.centroid
            u = ((r[1][0] - r[0][0]) / a, (r[1][1] - r[0][1]) / a) if a > b else ((r[2][0] - r[1][0]) / b, (r[2][1] - r[1][1]) / b)
            v = (-u[1], u[0])
            q = Polygon([(c.x + u[0] * s * (l / 2 - 9) + v[0] * k * w * 0.13, c.y + u[1] * s * (l / 2 - 9) + v[1] * k * w * 0.13) for s, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if g.buffer(1).contains(q):
                parts.append(dict(r=ring(q), z0=h - 0.2, z1=round(h + 2.6, 1), s='industrial_metal', t=(0.62, 0.64, 0.65)))
        if oid in RED:
            parts = parts[:1] + [dict(r=ring(g.buffer(-0.8)), z0=h - 0.3, z1=h + 0.4, s='roof_metal', t=(0.78, 0.33, 0.2))] + [dict(q, s='roof_metal', t=(0.78, 0.33, 0.2)) for q in parts[1:]]
        out.append(dict(id=f'shed_{oid}', name=tags.get('name', ''), x=cx, z=cz, h=h, rm=[[b['x'], b['z'], b['h']] for b in old], parts=parts))
    dst = os.path.join(HERE, 'city_sheds_sf.json')
    with open(dst + '.new', 'w') as f:
        f.write('{"note":"Written by tools/geo/city_piers_osm.py. Outlines: (c) OpenStreetMap contributors, ODbL.","towers":[\n' + ',\n'.join(json.dumps(t, separators=(',', ':')) for t in out) + '\n]}\n')
    os.replace(dst + '.new', dst)

    # decks: the mapped piers and an apron around the sheds
    solid = [Polygon(p['pts']).buffer(0) for p in wf['piers'] if not p['floating'] and len(p['pts']) > 4 and p['pts'][0] == p['pts'][-1] and p['name'] not in SKIP and X0 < p['pts'][0][0] < X1 and Z0 < p['pts'][0][1] < Z1]
    solid = [g for g in solid if g.area > 900 and np.mean(np.isnan(rim(g, 12))) > 0.3]
    area = unary_union([g.buffer(1.4, join_style=2) for g in solid] + [g.buffer(5.5, join_style=2) for _, _, g in sheds]).buffer(1.5, join_style=2).buffer(-1.5, join_style=2)
    decks = []
    for g in (area.geoms if hasattr(area, 'geoms') else [area]):
        g = Polygon(g.exterior, [i for i in g.interiors if Polygon(i).area > 400]).simplify(0.6)
        x0, z0, x1, z1 = g.bounds
        hs = [v for x in np.arange(x0, x1, 5) for z in np.arange(z0, z1, 5) if g.contains(Point(x, z)) for v in [ground(x, z)] if v == v]
        y = float(np.percentile(hs, 88)) + 0.12 if len(hs) > 8 else 3.4
        ring = lambda r: [[round(a, 2), round(b, 2)] for a, b in list(r.coords)[:-1]]
        decks.append(dict(y=round(min(max(y, 2.6), 5.2), 2), p=ring(orient(g, 1.0).exterior), o=[ring(i) for i in g.interiors]))
    # street ends: a pier with a long shed north of China Basin
    fronts = []
    for _, _, g in sheds:
        r = list(g.minimum_rotated_rectangle.exterior.coords)
        a, b = math.dist(r[0], r[1]), math.dist(r[1], r[2])
        if g.area < 3800 or max(a, b) < 1.7 * min(a, b) or g.centroid.y > -18150 or g.centroid.x < -3600:
            continue
        i = 0 if a > b else 1
        l, w = max(a, b), min(a, b)
        u = ((r[i + 1][0] - r[i][0]) / l, (r[i + 1][1] - r[i][1]) / l)
        c = g.minimum_rotated_rectangle.centroid
        for s in (-1, 1):
            at = lambda d, k=0: (c.x + u[0] * s * (l / 2 + d) - u[1] * k, c.y + u[1] * s * (l / 2 + d) + u[0] * k)
            if sum(ground(*at(d, k)) == ground(*at(d, k)) for d in (14, 26, 40) for k in (-w * 0.3, 0, w * 0.3)) >= 7:
                e = at(0.4)
                fronts.append(dict(x=round(e[0], 2), z=round(e[1], 2), dx=round(u[0] * s, 4), dz=round(u[1] * s, 4), w=round(min(w, 66), 1), y=round(float(ground(*at(8))), 2)))
    json.dump(dict(decks=decks, fronts=fronts), open(os.path.join(CACHE, 'piers.json'), 'w'), separators=(',', ':'))
    print(len(out), 'sheds', os.path.getsize(dst) // 1024, 'KB;', len(decks), 'decks', sum(len(d['p']) for d in decks), 'corners;', len(fronts), 'fronts')
    for f in fronts:
        print('  front', f)


if __name__ == '__main__':
    main(sys.argv[1]) if len(sys.argv) > 1 else sys.exit(__doc__)
