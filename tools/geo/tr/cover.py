"""Which tiles the country's tree has. Shapes in game metres; every level is a union of buffers around what a player looks at.

Fields come from data/tr/runways.json, towns from data/tr/relief_towns.json, so a new field or town only needs a new bake of the
tiles around it.
"""
from collections import Counter
from functools import lru_cache
import json
import pickle

from shapely import Point, box, prepare, union_all, wkb

from common import CACHE, DATA, IST, ROOT_LEVEL, RUNWAYS, bounds, local
from rasters import SHARED

GRADED = ('LTAC', 'LTBJ')              # fields whose runways lie level in the published tiles
OWN = 900                              # metres around a new runway inside İstanbul's tree whose ground this map makes itself

COUNTRY_IDS = {'r174737': 'Türkiye', 'r2514541': 'Kuzey Kıbrıs', 'r307787': 'Kıbrıs'}
# metres around the country's border: 32.8 km tiles, 16.4 km, 8.2 km, 4.1 km
MARGIN = {5: 230000, 6: 60000, 7: 26000, 8: 7000}


@lru_cache(1)
def borders():
    from base import project
    out = {}
    for name in ('turkey', 'cyprus'):
        with (CACHE/'osm'/f'{name}.pickle').open('rb') as f:
            for t, blob in pickle.load(f)['areas']:
                if t['id'] in COUNTRY_IDS:
                    out[COUNTRY_IDS[t['id']]] = project(wkb.loads(blob)).simplify(120).buffer(0)
    return out


@lru_cache(1)
def fields():
    rows = json.loads(RUNWAYS.read_text())['airports']
    return [f for f in rows if f['icao'] not in SHARED]


@lru_cache(1)
def towns():
    """Towns with buildings on the map (tools/geo/tr/towns): their streets need the 16 m ground."""
    f = DATA/'relief_towns.json'
    rows = json.loads(f.read_text())['towns'] if f.exists() else []
    for t in rows:
        t['x'], t['z'] = local(t['lon'], t['lat'])
    return rows


def places(near, pad):
    """Areas named on the command line: airfields (ICAO codes) or @file, a list of boxes in the cache."""
    out = []
    for name in filter(None, near.split(',')):
        if name[0] == '@':
            out += [box(*b).buffer(100) for b in json.loads((CACHE/name[1:]).read_text())]
        else:
            out.append(runway_area(next(f for f in fields() if f['icao'] == name), pad))
    return out


def runway_area(field, pad):
    return union_all([box(min(a['x'], b['x']), min(a['z'], b['z']), max(a['x'], b['x']), max(a['z'], b['z'])).buffer(pad)
                      for a, b in (r['ends'] for r in field['runways'])])


@lru_cache(1)
def zones():
    """level -> area whose tiles exist at that level (heights)."""
    land = union_all(list(borders().values()))
    z = {level: land.buffer(pad, quad_segs=4) for level, pad in MARGIN.items()}
    f, t = fields(), towns()
    z[9] = union_all([runway_area(a, 5200) for a in f] + [Point(p['x'], p['z']).buffer(p['radius']+2500) for p in t])
    z[10] = union_all([runway_area(a, 2600) for a in f] + [Point(p['x'], p['z']).buffer(p['radius']+800) for p in t])
    z[11] = union_all([runway_area(a, 1300) for a in f] + [Point(p['x'], p['z']).buffer(p.get('core', 0)) for p in t if p.get('core')])
    for level in (8, 9, 10):         # a fine area lies inside the coarser ones
        z[level] = union_all([z[level]]+[z[k] for k in range(level+1, 12)])
    for g in z.values():
        prepare(g)
    return z


def square(key):
    x, z, s = bounds(*key)
    return box(x, z, x+s, z+s)


@lru_cache(1)
def new_ground():
    g = union_all([runway_area(f, 1300) for f in fields() if f['icao'] not in GRADED])
    prepare(g)
    return g


def close(key):
    """New fields inside a published city: only their own ground is refined."""
    return new_ground().intersects(square(key))


@lru_cache(1)
def guests():
    """New fields inside İstanbul's shared tree."""
    x, z, s = bounds(*IST)
    return [f for f in fields() if x < f['center']['x'] < x+s and z < f['center']['z'] < z+s]


def shared(level, i, j):
    d = level-IST[0]
    return d >= 0 and i >> d == IST[1] and j >> d == IST[2]


@lru_cache(1)
def published():
    """The tree of the three cities as it was shipped: key -> record (kept by tiles.py freeze)."""
    f = CACHE/'published'/'index.json'
    return {tuple(r[:3]): r for r in json.loads(f.read_text())['nodes']}


def layout(rough=()):
    """key -> has children, for every tile outside İstanbul's own tree. rough: level 8 tiles whose relief asks for level 9."""
    z, old, rough = zones(), published(), set(rough)
    nodes = {}

    def visit(key):
        if key == IST:
            return
        level, i, j = key
        child = level+1
        if level >= 8 and key in old and old[key][3]:
            kids = True               # surveyed and corrected by hand: kept as published
        elif child <= 4:
            kids = True
        elif level == 8 and key in rough:
            kids = True
        else:
            kids = child in z and z[child].intersects(square(key)) and (level < 9 or key not in old or close(key))
        nodes[key] = kids
        if kids:
            for q in range(4):
                visit((child, 2*i+(q & 1), 2*j+(q >> 1)))
    visit((ROOT_LEVEL, 0, 0))
    return nodes


if __name__ == '__main__':
    b = borders()
    print({k: (round(v.area/1e6), [round(c/1000) for c in v.bounds]) for k, v in b.items()})
    n = layout()
    print(len(n), sorted(Counter(k[0] for k in n).items()))
