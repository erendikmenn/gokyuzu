"""Trees of the towns: takes the ones out that stand in ponds, on pitches or in houses, plants parks, avenues and yards.

  trees.py                   every town with a survey (build.py survey), JOBS at a time

../trees.py scattered trees over Ankara and İzmir from satellite greenness. This runs after it and after build.py:
  * trees in mapped water, pitches, quays and in the footprints of the installed survey go,
  * where a town has no trees yet: parks, woods, cemeteries, avenues and the yards between the houses get theirs.
Then: node tools/assets/packs.mjs --maps tr --only treeslow. A copy of the trees of ../trees.py is kept in <cache>/town_trees
by the first run, so that every run starts from them and not from its own ("towns" in trees.json says that they are in).
"""
from collections import Counter, defaultdict
import json
import multiprocessing as mp
import os
import struct

import numpy as np
import shapely as sh
from shapely import LineString, Polygon, STRtree

from townlib import CACHE, OUT, TOWNS, istanbul, local, tr  # noqa: F401
from extract import read
from survey import loop, region, tag_number
from city import protected                       # ../city.py
import city_ist as city
import ground

TREES = OUT / 'city/trees'
ROWS = CACHE.parent / 'town_rows'
KEPT = CACHE.parent / 'town_trees'                  # the tiles as ../trees.py left them
SIZE = 2000
TYPE = [('x', '<f4'), ('z', '<f4'), ('s', 'u1'), ('h', 'u1'), ('r', 'u1'), ('c', 'u1')]
HEIGHT = np.array([11.5, 6, 16, 12.5, 14, 13, 10, 13, 2.4])
BROAD, SMALL, _, CYPRESS, PINE, CONIFER, DATE, FAN, SHRUB = range(9)
WET = {'water', 'wetland', 'bay'}
CLEAR = {'pitch', 'swimming_pool', 'stadium', 'track', 'ice_rink', 'marina'}
# mapped green: share of an 8 m grid that carries a tree, species
GREEN = {'park': (.34, 'mix'), 'garden': (.34, 'mix'), 'wood': (.8, 'wood'), 'forest': (.8, 'wood'), 'cemetery': (.6, 'grave'),
         'grass': (.12, 'mix'), 'recreation_ground': (.16, 'mix'), 'village_green': (.2, 'mix'), 'orchard': (.5, 'small'),
         'playground': (.3, 'mix'), 'scrub': (.22, 'shrub')}
STREETS = {'primary': 6.5, 'secondary': 6, 'tertiary': 5.5, 'trunk': 9, 'residential': 4.6, 'pedestrian': 4, 'living_street': 4}
WARM = {'antalya', 'alanya', 'mersin', 'adana', 'izm', 'girne', 'gazimagusa', 'lefkosa', 'bodrum', 'fethiye', 'marmaris', 'kusadasi', 'iskenderun'}


def pick(kind, n, rng, warm, low):
    f = rng.random(n)
    if kind == 'wood':
        return np.select([f < .58, f < .72], [PINE, CONIFER], BROAD)
    if kind == 'grave':
        return np.select([f < .7, f < .82], [CYPRESS, SMALL], PINE)
    if kind == 'small':
        return np.full(n, SMALL)
    if kind == 'shrub':
        return np.where(f < .7, SHRUB, SMALL)
    out = np.select([f < .1, f < .36, f < .44, f < .54], [SHRUB, SMALL, CYPRESS, PINE], BROAD)
    if warm:
        out = np.where(low & (f > .82), np.where(f > .9, FAN, DATE), out)
    return out


TREE_LINE = 1950.      # metres; upper limit of planted trees round a monument on a summit, estimate (Erzurum, a city, lies as high)


def scatter(poly, step, share, rng):
    x0, z0, x1, z1 = poly.bounds
    if (x1-x0)*(z1-z0) > 4e8:
        return np.empty((0, 2))
    x, z = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step))
    p = np.stack([x.ravel(), z.ravel()], 1) + rng.uniform(-.42, .42, (x.size, 2))*step
    p = p[rng.random(len(p)) < share]
    return p[sh.contains_xy(poly, p[:, 0], p[:, 1])]


def survey(key):
    town = TOWNS[key]
    zone = region(town)
    rows = json.loads((ROWS / f'{key}.json').read_text())
    houses, homes = [], []
    for r in (r for tile in rows['tiles'].values() for r in tile):
        p = Polygon(r['p'])
        houses.append(p if p.is_valid else p.buffer(0))
        homes.append(not r.get('keep') and not (town.get('site') and ground.height(*r['a']) > TREE_LINE))      # walls, quays and remains have no garden
    wet, green, roads, streets = [], [], [], []
    clear = [g for g in city.as_polys(protected()[0]) if g.intersects(zone)]        # airfields and landmark sites, like the houses
    for oid, t, pts, holes in read(key):
        if oid[0] == 'n' or len(pts) < 2:
            continue
        road = t.get('highway')
        if road and t.get('tunnel') in (None, 'no'):
            line = LineString(city.proj(pts))
            half = (tag_number(t.get('lanes')) or 2)*1.75 + .8 if road not in ('footway', 'path', 'steps', 'cycleway') else 1.2
            roads.append(line.buffer(half+.6, 2))
            if road in STREETS and t.get('bridge') in (None, 'no'):
                streets.append((line, max(STREETS[road], half+1.8), road))
            continue
        if len(pts) < 4 or pts[0] != pts[-1]:
            continue
        kind = t.get('leisure') or t.get('natural') or t.get('landuse') or ''
        made = t.get('man_made')
        if not (kind in WET or kind in CLEAR or kind in GREEN or made in ('pier', 'quay', 'breakwater') or t.get('waterway') == 'riverbank'
                or t.get('amenity') == 'parking' or t.get('landuse') in GREEN):
            continue
        poly = loop(t, pts, holes) or Polygon(city.proj(pts), [city.proj(h) for h in holes if len(h) > 3])
        poly = poly if poly.is_valid else poly.buffer(0)
        if kind in WET or t.get('waterway') == 'riverbank':
            wet.append(poly)
        elif kind in CLEAR or made or t.get('amenity') == 'parking':
            clear.append(poly)
        else:
            green.append((poly, *GREEN[kind if kind in GREEN else t['landuse']]))
    return zone, houses, homes, wet + clear, green, roads, streets


def inside(points, shapes, grow=0.):
    """Mask of the points in any of the shapes."""
    out = np.zeros(len(points), bool)
    if len(points) and shapes:
        tree = STRtree(shapes)
        q = sh.points(points)
        hit = tree.query(q, predicate='dwithin', distance=grow)[0] if grow else tree.query(q, predicate='intersects')[0]
        out[hit] = True
    return out


def grow(key, before):
    """(shapes to keep free, new trees) of one town; the ground it shares with the towns `before` it is theirs."""
    zone, houses, homes, clear, green, roads, streets = survey(key)
    rng = np.random.default_rng(city.h32(key))
    warm = key in WARM
    pts, kinds = [], []
    old = [(i, j) for i, j in tiles_of(zone) if (KEPT / f'{i}_{j}.bin').exists()]
    covered = sh.union_all([sh.box(i*SIZE, j*SIZE, (i+1)*SIZE, (j+1)*SIZE) for i, j in old if count(KEPT / f'{i}_{j}.bin') > 400]) if old else Polygon()
    if old:                                         # a wood, park or cemetery that ../trees.py left empty is planted here
        have = np.concatenate([load(KEPT / f'{i}_{j}.bin') for i, j in old])
        have = STRtree(sh.points(have['x'].astype(float), have['z'].astype(float)))
        parts = [(p.intersection(covered), share) for p, share, _ in green if p.area > 20000]
        covered = covered.difference(sh.union_all([p for p, share in parts if p.area > 20000
                                                   and len(have.query(p, predicate='contains')) < .1*share*p.area/64]))
    shared = [q for q in (region(TOWNS[k]) for k in before) if q.intersects(zone)]
    bare = zone.difference(sh.union_all([covered, *shared]))
    if not bare.is_empty:
        sh.prepare(bare)
        for poly, share, kind in green:
            q = poly.intersection(bare)
            if not q.is_empty:
                p = scatter(q, 8., share, rng)
                pts.append(p)
                kinds.append(np.full(len(p), {'wood': 1, 'grave': 2, 'small': 3, 'shrub': 4}.get(kind, 0)))
        for line, off, road in streets:
            if road in ('residential', 'living_street') and rng.random() < .55 or not bare.intersects(line):
                continue
            n = int(line.length // 13)
            if n < 1:
                continue
            for side in (-1, 1):
                s = (np.arange(n)+.5)*13 + rng.uniform(-2, 2, n)
                s = s[rng.random(n) < (.7 if road not in ('residential', 'living_street') else .45)]
                a, b = sh.line_interpolate_point(line, s), sh.line_interpolate_point(line, np.minimum(s+1, line.length))
                a, b = sh.get_coordinates(a), sh.get_coordinates(b)
                d = b-a
                L = np.hypot(d[:, 0], d[:, 1])
                ok = L > .2
                a, d, L = a[ok], d[ok], L[ok]
                p = a + np.stack([-d[:, 1], d[:, 0]], 1)/L[:, None]*off*side
                pts.append(p)
                kinds.append(np.zeros(len(p), int))
        # yards: near a house, not in it
        c = np.array([h.representative_point().coords[0] for h, home in zip(houses, homes) if home]).reshape(-1, 2)
        c = c[rng.random(len(c)) < .8]
        p = np.concatenate([c + rng.normal(0, 13, c.shape) for _ in range(2)])
        near = inside(p, houses, 14.)
        p = p[near]
        pts.append(p)
        kinds.append(np.zeros(len(p), int))
    if not pts:
        return clear, houses, np.empty(0, TYPE)
    p, kind = np.concatenate(pts), np.concatenate(kinds)
    town = TOWNS[key]
    if town.get('site'):                            # a summit is bare unless a wood is mapped on it
        high = np.array([ground.height(*q) > TREE_LINE for q in p], bool)
        p, kind = p[~high | (kind == 1)], kind[~high | (kind == 1)]
    ok = sh.contains_xy(bare, p[:, 0], p[:, 1]) & ~inside(p, clear) & ~inside(p, roads) & ~inside(p, houses, 2.2)
    p, kind = p[ok], kind[ok]
    low = np.array([0 < ground.height(*q) < 40 for q in p]) if warm else np.zeros(len(p), bool)
    dry = np.array([not ground.sea(*q) for q in p], bool)
    p, kind, low = p[dry], kind[dry], low[dry]
    species = np.zeros(len(p), int)
    for k, name in enumerate(('mix', 'wood', 'grave', 'small', 'shrub')):
        m = kind == k
        species[m] = pick(name, m.sum(), rng, warm, low[m])
    out = np.empty(len(p), TYPE)
    out['x'], out['z'], out['s'] = p[:, 0], p[:, 1], species
    out['h'] = np.clip(np.rint(4*HEIGHT[species]*rng.uniform(.62, 1.15, len(p))), 4, 255)
    out['r'], out['c'] = rng.integers(0, 256, len(p)), rng.integers(0, 256, len(p))
    return clear, houses, out


def tiles_of(zone):
    x0, z0, x1, z1 = zone.bounds
    return [(i, j) for i in range(int(x0//SIZE), int(x1//SIZE)+1) for j in range(int(z0//SIZE), int(z1//SIZE)+1)
            if not istanbul(i*SIZE, j*SIZE) and zone.intersects(sh.box(i*SIZE, j*SIZE, (i+1)*SIZE, (j+1)*SIZE))]


def count(f):
    return struct.unpack('<I', f.read_bytes()[12:16])[0]


def load(f):
    return np.frombuffer(f.read_bytes(), TYPE, offset=16) if f.exists() else np.empty(0, TYPE)


def put(f, data):
    if f.exists() and f.read_bytes() == data:
        return
    tmp = f.with_suffix('.tmp')
    tmp.write_bytes(data)
    os.replace(tmp, f)


def plant(job):
    """{tile: (the kept trees that stand in something, new trees)} of one town. Towns share tiles: main() adds them up."""
    key, before = job
    clear, houses, new = grow(key, before)
    i, j = new['x']//SIZE, new['z']//SIZE
    out = {}
    for at in tiles_of(region(TOWNS[key])):
        was = load(KEPT / f'{at[0]}_{at[1]}.bin')
        p = np.stack([was['x'], was['z']], 1).astype(float)
        out[at] = inside(p, clear) | inside(p, houses, .6), new[(i == at[0]) & (j == at[1])]
    return key, out


def main():
    have = {f.stem for f in ROWS.glob('*.json')}
    keys = [k for k in TOWNS if k in have]
    meta = json.loads((TREES / 'trees.json').read_text())
    KEPT.mkdir(parents=True, exist_ok=True)
    if not any(KEPT.iterdir()):
        if meta.get('towns'):
            raise SystemExit(f'{TREES} holds the trees of this tool already: copy <cache>/town_trees along or run ../trees.py first')
        for f in TREES.glob('*_*.bin'):
            (KEPT / f.name).write_bytes(f.read_bytes())
    old = {tuple(map(int, f.stem.split('_'))): count(f) for f in KEPT.glob('*_*.bin')}
    tiles = dict(old)
    gone, new = {}, defaultdict(list)
    jobs = sorted(((k, keys[:n]) for n, k in enumerate(keys)), key=lambda q: -(ROWS / f'{q[0]}.json').stat().st_size)
    with mp.get_context('spawn').Pool(int(os.environ.get('JOBS', 6))) as pool:
        for key, part in pool.imap_unordered(plant, jobs, chunksize=1):
            for at, (hit, rows) in part.items():
                gone[at] = gone.get(at, False) | hit
                new[at].append((keys.index(key), rows))
            print(key, sum(int(h.sum()) for h, _ in part.values()), 'out', sum(len(r) for _, r in part.values()), 'in', flush=True)
    for (i, j), hit in gone.items():
        rows = np.concatenate([load(KEPT / f'{i}_{j}.bin')[~hit], *(r for _, r in sorted(new[i, j], key=lambda q: q[0]))])
        if len(rows):
            put(TREES / f'{i}_{j}.bin', struct.pack('<4siiI', b'TRE1', i, j, len(rows)) + rows.tobytes())
            tiles[i, j] = len(rows)
        else:
            tiles.pop((i, j), None)
    for f in TREES.glob('*_*.bin'):
        if tuple(map(int, f.stem.split('_'))) not in tiles:
            f.unlink()                                 # planted by an earlier run
    counts = Counter()
    for (i, j), n in tiles.items():
        for s, k in enumerate(np.bincount(load(TREES / f'{i}_{j}.bin')['s'], minlength=9)):
            counts[meta['species'][s]] += int(k)
    own = {**meta, 'towns': len(keys), 'tiles': [dict(i=i, j=j, n=n) for (i, j), n in sorted(tiles.items())], 'counts': dict(counts)}
    put(TREES / 'trees.json', json.dumps(own, ensure_ascii=False, separators=(',', ':')).encode())
    # the list the game reads: İstanbul's tiles, then ours (as ../package.py writes it)
    base = json.loads((OUT.parent / 'ist/city/trees/trees.json').read_text())
    both = {**own, 'tiles': own['tiles']+base['tiles'], 'counts': dict(counts + Counter(base['counts']))}
    put(TREES / 'region.json', json.dumps(both, ensure_ascii=False, separators=(',', ':')).encode())
    print(len(own['tiles']), 'tiles', sum(counts.values()), 'trees')


if __name__ == '__main__':
    main()
