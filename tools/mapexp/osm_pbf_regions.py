"""OSM base layers of whole ground regions (tools/mapexp/regions.py) from a local .osm.pbf, instead of one Overpass query
per region (osm_fetch.py): the same selection, the same Overpass `out geom` layout, so build_overlay.py reads the files
unchanged. One pass for any number of regions.

usage: python tools/mapexp/osm_pbf_regions.py --pbf <turkey-*.osm.pbf or a cut-out> ltba ltfj levent kadikoy bati
Output: .cache/mapexp/osm_<name>.json
"""
import argparse
import json
import os
import time

import osmium

from regions import CACHE, bbox_lonlat
from v2_pbf_osm import KEYS, rel_wanted, way_wanted
from v2_pbf_buildings import ring_geom


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pbf', required=True)
    ap.add_argument('names', nargs='+')
    a = ap.parse_args()
    rects = {n: bbox_lonlat(n) for n in a.names}   # s, w, n, e
    out = {n: [] for n in a.names}
    t0 = time.time()

    def put(lons, lats, el):
        w, e, s, n = min(lons), max(lons), min(lats), max(lats)
        for name, (rs, rw, rn, re_) in rects.items():
            if e >= rw and w <= re_ and n >= rs and s <= rn:
                out[name].append(el)

    fp = (osmium.FileProcessor(a.pbf).with_locations()
          .with_areas(osmium.filter.KeyFilter('landuse', 'leisure', 'natural', 'amenity'))
          .with_filter(osmium.filter.KeyFilter(*KEYS)))
    rtype, cand = {}, []   # relation id -> type tag (libosmium areas drop it), resolved after the loop
    for o in fp:
        if o.is_relation():
            rtype[o.id] = o.tags.get('type')
        elif o.is_way():
            t = dict(o.tags)
            if not way_wanted(t):
                continue
            try:
                g = [{'lat': round(n.lat, 7), 'lon': round(n.lon, 7)} for n in o.nodes]
            except osmium.InvalidLocationError:
                continue
            if len(g) > 1:
                put([p['lon'] for p in g], [p['lat'] for p in g],
                    {'type': 'way', 'id': o.id, 'nodes': [o.nodes[0].ref, o.nodes[-1].ref], 'geometry': g, 'tags': t})
        elif o.is_area() and not o.from_way():
            t = dict(o.tags)
            if not rel_wanted(t):
                continue
            mem, lons, lats = [], [], []
            for r in o.outer_rings():
                mem.append({'type': 'way', 'role': 'outer', 'geometry': ring_geom(r)})
                lons += [n.lon for n in r]
                lats += [n.lat for n in r]
                mem += [{'type': 'way', 'role': 'inner', 'geometry': ring_geom(h)} for h in o.inner_rings(r)]
            if mem:
                cand.append((lons, lats, {'type': 'relation', 'id': o.orig_id(), 'members': mem,
                                          'tags': {**t, 'type': 'multipolygon'}}))
    for lons, lats, el in cand:
        if rtype.get(el['id']) == 'multipolygon':
            put(lons, lats, el)
    CACHE.mkdir(parents=True, exist_ok=True)
    for n, els in out.items():
        f = CACHE / f'osm_{n}.json'
        tmp = f.with_suffix('.tmp')
        tmp.write_text(json.dumps({'elements': els, 'source': os.path.basename(a.pbf)}))
        tmp.replace(f)
        print(n, len(els), 'elements,', sum('highway' in e['tags'] for e in els), 'highways')
    print(f'{time.time() - t0:.0f} s')


if __name__ == '__main__':
    main()
