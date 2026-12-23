"""Trees where the aerial photo shows a crown, for the districts and islands that the tree pack left bare → assets/sf/city/trees.

  python tools/geo/trees_canopy.py            all 2 km tiles with buildings and hardly a tree, and the bay islands
  python tools/geo/trees_canopy.py --dry      count only
  python tools/geo/trees_canopy.py islands <norcal.osm.pbf>     once: mapped trees of the islands → data/sf/cache/islands_osm.json
  python tools/geo/trees_canopy.py roads <norcal.osm.pbf>       once: freeways with their lanes → data/sf/cache/roads_osm.json

city_trees.py asked for a dark crown over half of a 9 m cell, and for back yards on an OSM residential area. The flats of
East Oakland, Fruitvale, San Leandro and South San Francisco have neither: 7470 buildings and 57 trees in one tile.
Here every crown of the 1 m photo (USDA NAIP, public domain, assets/sf/terrain/img/8) is one tree: its trunk in the middle of
the crown, its height from the crown's width (an estimate: 1.5 m of height for each metre of crown). Kept clear: the houses
(the 4 m obstacle grid of the city tiles; a trunk that would stand in a wall moves up to 6 m away), other trees, airports.
No tree at all, old or new, stands in a freeway's lanes or decks, within CLEAR of a runway's end, or in a landmark's walls.
Trees that OpenStreetMap maps on Alcatraz and Treasure Island are added as well.
Needs scipy. Starts from data/sf/cache/trees_orig (made on the first run), so a second run changes nothing.
"""
import gzip
import json
import os
import shutil
import struct
import subprocess
import sys
from collections import Counter

import numpy as np
import shapely
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, maximum_filter, uniform_filter
from shapely import STRtree
from shapely.geometry import LineString, Polygon

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CITY = os.path.join(ROOT, 'assets', 'sf', 'city')
OUT = os.path.join(CITY, 'trees')
ORIG = os.path.join(ROOT, 'data', 'sf', 'cache', 'trees_orig')
IMG = os.path.join(ROOT, 'assets', 'sf', 'terrain', 'img', '8')
RX, RZ, S8, T = -63488.0, -75776.0, 512, 2000
CORE = (-17408.0, -29696.0, 21504.0, 8192.0)     # where the photo has 1 m pixels
ROADS = os.path.join(ROOT, 'data', 'sf', 'cache', 'roads_osm.json')
ISLANDS = {(-3, -12), (-1, -12), (0, -12), (0, -11), (-1, -11)}      # Alcatraz, Treasure Island, Yerba Buena Island
REF_H = {'broadleaf': 12, 'small': 7, 'eucalyptus': 28, 'cypress': 14, 'pine': 18, 'conifer': 22, 'palm_date': 11, 'palm_fan': 16, 'shrub': 2}
CLEAR = (600, 150)                                # metres beyond a runway's end, metres to each side of its centre line
REC = np.dtype([('x', '<f4'), ('z', '<f4'), ('s', 'u1'), ('h', 'u1'), ('r', 'u1'), ('c', 'u1')])


def read(path):
    if not os.path.exists(path):
        return np.zeros(0, REC)
    d = open(path, 'rb').read()
    return np.frombuffer(d[16:], REC)


def write(path, data):
    with open(path + '.new', 'wb') as f:
        f.write(data)
    os.replace(path + '.new', path)


def photo(x0, z0, x1, z1):
    """RGBA of the 1 m photo, row 0 at z0."""
    im = Image.new('RGBA', (x1 - x0, z1 - z0))
    for i in range(int((x0 - RX) // S8), int((x1 - 1 - RX) // S8) + 1):
        for j in range(int((z0 - RZ) // S8), int((z1 - 1 - RZ) // S8) + 1):
            p = os.path.join(IMG, f'{i}_{j}.webp')
            if os.path.exists(p):
                im.paste(Image.open(p).convert('RGBA'), (int(RX + i * S8 - x0), int(RZ + j * S8 - z0)))
    return np.asarray(im, np.float32)


def crowns(a):
    """(col, row, radius) of every crown: green, not bright, rough (a lawn is smooth), on land."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = (r + g + b) / 3
    exg = (2 * g - r - b) / (r + g + b + 1)
    var = uniform_filter(lum * lum, 5) - uniform_filter(lum, 5) ** 2
    land = uniform_filter((a[..., 3] > 250).astype(np.float32), 3) > 0.99
    m = gaussian_filter(((exg > 0.03) & (lum < 125) & (var > 40)).astype(np.float32), 0.8) > 0.5
    m &= land
    d = gaussian_filter(distance_transform_edt(m), 0.7)
    rr, cc = np.nonzero((d == maximum_filter(d, 5)) & (d > 1.5))
    order = np.argsort(-d[rr, cc])
    taken, out = np.zeros(d.shape, bool), []
    for k in order:                                          # wide crowns first, each keeps its own ground
        y, x, w = rr[k], cc[k], min(float(d[rr[k], cc[k]]) + 0.6, 7.0)
        if taken[y, x]:
            continue
        q = int(max(5, round(w * 1.7)))
        taken[max(0, y - q):y + q + 1, max(0, x - q):x + q + 1] = True
        out.append((x + 0.5, y + 0.5, w))
    return np.array(out, np.float32).reshape(-1, 3)


def houses(x0, z0):
    """4 m cells of a 2 km tile: True where a building stands (OBS1: header, solids of 16 bytes, u16 raster of index + 1)."""
    m = np.zeros((T // 4, T // 4), bool)
    for a in range(2):
        for b in range(2):
            p = os.path.join(CITY, 'obst', f'{x0 // 1000 + a}_{z0 // 1000 + b}.bin.gz')
            if os.path.exists(p):
                d = gzip.open(p).read()
                n = 250
                m[b * n:(b + 1) * n, a * n:(a + 1) * n] = np.frombuffer(d[-2 * n * n:], '<u2').reshape(n, n) > 0
    return m


def beside(c, m):
    """Crowns (metres in the tile) with the trunk moved out of the houses; those too deep inside one are dropped."""
    d, (ri, ci) = distance_transform_edt(m, return_indices=True)
    x, z = (c[:, 0] / 4).astype(int).clip(0, m.shape[1] - 1), (c[:, 1] / 4).astype(int).clip(0, m.shape[0] - 1)
    inside, far = m[z, x], d[z, x] * 4
    c[inside, 0], c[inside, 1] = ci[z, x][inside] * 4 + 2, ri[z, x][inside] * 4 + 2
    return c[~inside | (far <= 6)]


def species(w, u, v, hill):
    if w > 4.2:
        return 'eucalyptus' if u < (0.35 if hill else 0.08) else 'pine' if u < 0.2 + 0.2 * hill else 'broadleaf'
    if w < 2.4:
        return 'small' if u < 0.9 else 'cypress' if v < 0.7 else 'palm_fan'
    return 'broadleaf' if u < 0.6 else 'small' if u < 0.9 else 'pine'


def islands(pbf):
    import osmium
    from geo import lonlat_to_local
    boxes = {'alcatraz': (-4750, -23350, -4100, -22750), 'treasure': (-1300, -23600, 1500, -20600)}
    at = lambda q: [round(float(v), 1) for v in lonlat_to_local(q.lon, q.lat)[:2]]
    box = lambda p: next((k for k, b in boxes.items() if b[0] < p[0] < b[2] and b[1] < p[1] < b[3]), None)
    out = []
    for o in osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter('natural')):
        kind = o.tags.get('natural')
        if o.is_node() and kind == 'tree':
            p = at(o.location)
            if box(p):
                out.append(dict(box=box(p), kind='node', p=p))
        elif o.is_way() and kind == 'tree_row':
            p = [at(n) for n in o.nodes if n.location.valid()]
            if p and box(p[0]):
                out.append(dict(box=box(p[0]), kind='row', p=p))
    json.dump(out, open(os.path.join(ROOT, 'data', 'sf', 'cache', 'islands_osm.json'), 'w'))
    print(Counter((o['box'], o['kind']) for o in out))


def roads(pbf):
    import osmium
    from geo import lonlat_to_local
    out = []
    for o in osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.KeyFilter('highway')):
        if o.is_way() and o.tags['highway'] in ('motorway', 'motorway_link', 'trunk', 'trunk_link') and 'tunnel' not in o.tags:
            p = [[round(float(v), 1) for v in lonlat_to_local(n.lon, n.lat)[:2]] for n in o.nodes if n.location.valid()]
            if len(p) > 1 and any(CORE[0] < x < CORE[2] and CORE[1] < z < CORE[3] for x, z in p):
                out.append(dict(n=int((o.tags.get('lanes') or '').split(';')[0] or (4 if o.tags['highway'] == 'motorway' else 1)), p=p))
    json.dump(out, open(ROADS, 'w'), separators=(',', ':'))
    print(len(out), 'roads')


def approaches():
    """The ground in front of every runway end."""
    out = []
    for a in json.load(open(os.path.join(ROOT, 'data', 'sf', 'runways.json')))['airports']:
        for w in a['runways']:
            p, q = ((e['x'], e['z']) for e in w['ends'])
            L = np.hypot(q[0] - p[0], q[1] - p[1])
            u = ((q[0] - p[0]) / L * CLEAR[0], (q[1] - p[1]) / L * CLEAR[0])
            out.append(LineString([(p[0] - u[0], p[1] - u[1]), (q[0] + u[0], q[1] + u[1])]).buffer(CLEAR[1], cap_style='flat'))
    return out


def walls():
    """[outline, bottom, top] of the landmarks' collision boxes; bottom and top above the sea, or above the ground (base 'terrain')."""
    out = []
    for d in json.load(open(os.path.join(ROOT, 'assets', 'sf', 'landmarks', 'index.json')))['landmarks']:
        if d['id'].startswith('fw_') or d.get('instances'):
            continue
        c, s, sea = np.cos(d['heading']), np.sin(d['heading']), d['base'] == 'absolute'
        for b in d['collision']:
            if b['t'] != 'box':
                continue
            x, y, z = b['c']
            a = d['heading'] - b.get('yaw', 0)
            m, u, v = (d['origin']['x'] + x * c - z * s, d['origin']['z'] + x * s + z * c), (np.cos(a) * b['h'][0], np.sin(a) * b['h'][0]), (-np.sin(a) * b['h'][2], np.cos(a) * b['h'][2])
            out.append((Polygon([(m[0] + i * u[0] + j * v[0], m[1] + i * u[1] + j * v[1]) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]), y - b['h'][1], y + b['h'][1], sea))
    return out


def main():
    dry = '--dry' in sys.argv
    if not os.path.isdir(ORIG):
        shutil.copytree(OUT, ORIG)
    pack = json.load(open(os.path.join(ORIG, 'trees.json')))
    names = pack['species']
    index = json.load(open(os.path.join(CITY, 'index.json')))
    built = Counter()
    for t in index['levels'][0]['tiles']:
        built[t['i'] // 4, t['j'] // 4] += t.get('buildings', 0)
    have = {(t['i'], t['j']): t['n'] for t in pack['tiles']}
    todo = {k for k, n in built.items() if n >= 40 and have.get(k, 0) < 0.35 * n
                   and CORE[0] <= k[0] * T + 1000 <= CORE[2] and CORE[1] <= k[1] * T + 1000 <= CORE[3]} | ISLANDS
    decks = [LineString([q[:2] for q in d['p']]).buffer(d['w'] / 2 + 4) for d in json.load(open(os.path.join(ROOT, 'blender', 'landmarks', 'freeways.json')))['decks'] if len(d['p']) > 1]
    zones = [Polygon(z).buffer(0) for a in json.load(open(os.path.join(ROOT, 'assets', 'sf', 'airports', 'exclusions.json'))).get('airports', {}).values()
             for z in a.get('zones', []) if len(z) > 2]
    lanes = [LineString(w['p']).buffer(w['n'] * 1.8 + 2, cap_style='flat') for w in json.load(open(ROADS))]
    block = STRtree(decks + zones)
    never = STRtree([g.buffer(-3) for g in decks] + lanes + approaches())
    W = walls()
    wall = STRtree([w[0] for w in W])
    mapped = os.path.join(ROOT, 'data', 'sf', 'cache', 'islands_osm.json')
    osm = json.load(open(mapped)) if os.path.exists(mapped) else []
    points = [t['p'] for t in osm if t['kind'] == 'node']
    for t in osm:
        if t['kind'] == 'row':
            ln = LineString(t['p'])
            points += [ln.interpolate(k * 9).coords[0] for k in range(int(ln.length // 9) + 1)]
    added, gone, counts, tiles, changed, inside = 0, 0, Counter(), [], 0, []

    def clear(t):
        """Which of these trees may stand; the ones inside a landmark's outline are noted (the ground there decides, below)."""
        g, ok = shapely.points(np.stack([t['x'], t['z']], 1).astype(float)), np.ones(len(t), bool)
        ok[never.query(g, predicate='intersects')[0]] = False
        for k, w in zip(*wall.query(g, predicate='intersects')):
            if ok[k] and not (W[w][3] or W[w][1] > t['h'][k] / 4 or W[w][2] < 1):
                ok[k] = False                                # (the walls of a model that stands on the ground)
            elif ok[k] and W[w][3]:
                inside.append((float(t['x'][k]), float(t['z'][k]), t['h'][k] / 4, W[w][1], W[w][2]))
        return ok

    def plant(i, j):
        x0, z0 = i * T, j * T
        old = read(os.path.join(ORIG, f'{i}_{j}.bin'))
        c = beside(crowns(photo(x0, z0, x0 + T, z0 + T)), houses(x0, z0))
        c[:, 0] += x0
        c[:, 1] += z0
        here = np.array([(x, z, 2.6) for x, z in points if x0 <= x < x0 + T and z0 <= z < z0 + T], np.float32).reshape(-1, 3)
        c = np.concatenate([here, c])
        if len(c):
            g = shapely.points(c[:, :2].astype(float))
            ok = np.ones(len(c), bool)
            ok[block.query(g, predicate='intersects')[0]] = False
            if len(old):
                ok[STRtree(shapely.points(np.stack([old['x'], old['z']], 1).astype(float))).query(g, predicate='dwithin', distance=5.0)[0]] = False
            if len(here):                                    # a mapped tree and its own crown on the photo: once
                near = STRtree(g[:len(here)]).query(g[len(here):], predicate='dwithin', distance=5.0)[0]
                ok[near + len(here)] = False
            c = c[ok]
        rng = np.random.default_rng(((i + 100) << 10) + j + 100)
        new = np.zeros(len(c), REC)
        hill = (i, j) in ISLANDS or x0 >= 18000
        for k, (x, z, w) in enumerate(c):
            u, v = rng.random(2)
            s = species(w, u, v, hill)
            h = min(max(w * 2 * 1.5 * (0.85 + 0.3 * v), 0.4 * REF_H[s]), 1.3 * REF_H[s])
            new[k] = (x, z, names.index(s), min(255, round(h * 4)), rng.integers(256), rng.integers(256))
        return old, new

    result = {}
    for i, j in sorted(todo | set(have)):
        old, new = plant(i, j) if (i, j) in todo else (read(os.path.join(ORIG, f'{i}_{j}.bin')), np.zeros(0, REC))
        result[i, j] = [t[clear(t)] if len(t) else t for t in (old, new)]
        gone += len(old) - len(result[i, j][0])
        added += len(result[i, j][1])
        if (i, j) in todo:
            print(f'{i}_{j}: {built[i, j]} buildings, {len(old)} trees + {len(result[i, j][1])}', flush=True)
    if inside:                                               # models placed above the sea: does a wall meet the tree?
        tmp = os.path.join(ROOT, 'data', 'sf', 'cache', 'trees_ground.json')
        json.dump([{'p': [q[:2]]} for q in inside], open(tmp, 'w'))
        subprocess.run(['node', os.path.join(ROOT, 'tools', 'geo', 'ground_at.mjs'), tmp], check=True, stdout=subprocess.DEVNULL)
        bad = {q[:2] for q, g in zip(inside, json.load(open(tmp))) if q[3] < g['g'][0] + q[2] and q[4] > g['g'][0] + 1}
        os.remove(tmp)
        for k, pair in result.items():
            for e, t in enumerate(pair):
                ok = np.array([(float(x), float(z)) not in bad for x, z in zip(t['x'], t['z'])], bool)
                gone += int((~ok).sum()) if e == 0 else 0
                added -= int((~ok).sum()) if e else 0
                pair[e] = t[ok] if len(t) else t
    for (i, j), pair in result.items():
        both = np.concatenate(pair)
        if not len(both):
            continue
        tiles.append({'i': i, 'j': j, 'n': len(both)})
        counts.update(names[s] for s in both['s'])
        data, path = struct.pack('<4siii', b'TRE1', i, j, len(both)) + both.tobytes(), os.path.join(OUT, f'{i}_{j}.bin')
        if not dry and not (os.path.exists(path) and open(path, 'rb').read() == data):
            write(path, data)
            changed += 1
    if not dry:
        order = {(t['i'], t['j']): k for k, t in enumerate(pack['tiles'])}
        pack['tiles'] = sorted(tiles, key=lambda t: order.get((t['i'], t['j']), 1e9))
        pack['counts'] = {k: counts[k] for k in dict.fromkeys([*pack['counts'], *counts])}
        write(os.path.join(OUT, 'trees.json'), json.dumps(pack).encode())
    print(f'{len(todo)} tiles, {added} trees added; {gone} old ones taken from lanes, decks, runway ends and walls; {changed} files written')


if __name__ == '__main__':
    {'islands': islands, 'roads': roads}[sys.argv[1]](sys.argv[2]) if sys.argv[1:2] in (['islands'], ['roads']) else main()
