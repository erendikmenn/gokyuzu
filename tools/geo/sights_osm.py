"""Outlines of the Bay Area sights that blender/landmarks/sights.py models → blender/landmarks/sights.json.

From the building outlines that city_towers_osm.py caches (OpenStreetMap, (c) contributors, ODbL): centre in the map frame
(x east, z south), size and heading of the long side, corners from the centre.
  python tools/geo/sights_osm.py areas <norcal.osm.pbf>     once: buildings with courts and stadiums -> data/sf/cache/sights_areas.json
  python tools/geo/sights_osm.py
"""
import json
import math
import os
import pickle
import sys

from shapely import affinity
from shapely.geometry import Polygon

from geo import lonlat_to_local

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
WANT = {32946942: 'grace', 436473547: 'stmary', 225193440: 'ignatius', 29902626: 'peter_paul', 30675038: 'conservatory',
        287921407: 'dutch_mill', 287927026: 'murphy_mill', 23426633: 'oakland_arena', 28695389: 'academy', 41745855: 'claremont',
        52391545: 'oakland_temple', 36977855: 'oakland_city_hall', 91760682: 'tribune', 26720620: 'christ_the_light', 29397734: 'cow_palace',
        1418972816: 'deyoung_top', 444230154: 'deyoung_base', 256442760: 'dolores', 624682367: 'mount_davis',
        32865161: 'opera', 32865757: 'veterans', 32865746: 'davies', 24588037: 'asian', 41692824: 'sfmoma', 288387755: 'mason_a',
        288387757: 'mason_b', 398609305: 'mason_c', 398613751: 'mason_d', 398613752: 'mason_e'}
AREAS = {'de Young Museum': 'deyoung', 'California Memorial Stadium': 'memorial', 'The Campanile (Sather Tower)': 'sather',
         'Legion of Honor': 'legion', 'California Palace of the Legion of Honor': 'legion', 'Kezar Stadium': 'kezar'}
CACHE = os.path.join(ROOT, 'data', 'sf', 'cache', 'sights_areas.json')


def areas(pbf):
    import osmium
    out = []
    ring = lambda r: [[round(float(v), 2) for v in lonlat_to_local(q.lon, q.lat)[:2]] for q in r]
    for o in osmium.FileProcessor(pbf).with_filter(osmium.filter.KeyFilter('building', 'leisure', 'tourism')).with_areas():
        if o.is_area() and o.tags.get('name') in AREAS:
            for r in o.outer_rings():
                out.append(dict(name=o.tags['name'], p=ring(r), o=[ring(i) for i in o.inner_rings(r)]))
    json.dump(out, open(CACHE, 'w'))
    print(len(out), 'areas', [a['name'] for a in out])


def flat(g):
    """Triangles of a polygon with holes."""
    from shapely import constrained_delaunay_triangles
    return [[[round(a, 2), round(b, 2)] for a, b in list(t.exterior.coords)[:3]] for t in constrained_delaunay_triangles(g).geoms]


def main():
    out = {}
    for oid, _, pts in pickle.load(open(os.path.join(ROOT, 'data', 'sf', 'cache', 'osm_buildings.pkl'), 'rb')):
        if oid not in WANT:
            continue
        g = Polygon(pts).buffer(0)
        g = (g if g.geom_type == 'Polygon' else max(g.geoms, key=lambda q: q.area))
        c, r = g.centroid, list(g.minimum_rotated_rectangle.exterior.coords)
        a, b = math.dist(r[0], r[1]), math.dist(r[1], r[2])
        i = 0 if a > b else 1
        out[WANT[oid]] = dict(osm=oid, c=[round(c.x, 2), round(c.y, 2)], size=[round(max(a, b), 1), round(min(a, b), 1)],
                              axis=round(math.degrees(math.atan2(r[i + 1][0] - r[i][0], -(r[i + 1][1] - r[i][1]))) % 180, 2),
                              pts=[[round(x - c.x, 2), round(z - c.y, 2)] for x, z in list(g.simplify(0.4).exterior.coords)[:-1]])
    missing = set(WANT.values()) - set(out)
    assert not missing, missing
    for a in json.load(open(CACHE)):
        k = AREAS.get(a['name'])
        g = Polygon(a['p'], a['o']).simplify(0.3) if k else None
        if k is None or not (abs(g.centroid.x) < 14000 and -30000 < g.centroid.y < 0):
            continue
        c = g.centroid
        g = affinity.translate(g, -c.x, -c.y)
        rings = lambda r: [[round(x, 2), round(z, 2)] for x, z in list(r.coords)[:-1]]
        r = list(g.minimum_rotated_rectangle.exterior.coords)
        i = 0 if math.dist(r[0], r[1]) > math.dist(r[1], r[2]) else 1
        out[k] = dict(c=[round(c.x, 2), round(c.y, 2)], axis=round(math.degrees(math.atan2(r[i + 1][0] - r[i][0], -(r[i + 1][1] - r[i][1]))) % 180, 2),
                      size=sorted((round(math.dist(r[0], r[1]), 1), round(math.dist(r[1], r[2]), 1)), reverse=True), pts=rings(g.exterior), holes=[rings(h) for h in g.interiors])
        if k == 'deyoung':
            out[k]['roof'] = flat(g)
    dst = os.path.join(ROOT, 'blender', 'landmarks', 'sights.json')
    with open(dst + '.new', 'w') as f:
        f.write('{"note":"tools/geo/sights_osm.py. Outlines: (c) OpenStreetMap contributors, ODbL.",\n' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(v, separators=(",", ":"))}' for k, v in out.items()) + '}\n')
    os.replace(dst + '.new', dst)
    print(len(out), 'outlines', os.path.getsize(dst), 'bytes', {k: (v['c'], v['axis'], v['size']) for k, v in out.items() if 'holes' in v})


if __name__ == '__main__':
    areas(sys.argv[2]) if sys.argv[1:2] == ['areas'] else main()
