"""Map v2, city scale: OSM base layers (roads, rail, land use, leisure, natural, squares, piers, …) per 2 km draft cell
from the Geofabrik Turkey extract, for the cells outside the 8 km core.

usage: .venv/bin/python tools/mapexp/v2_pbf_osm.py [--all] [--also 'cx,cz;cx,cz']   (--also: extra cells, e.g. a core cell to compare)

The core cells (whole 2048 m body inside REGIONS['core']) keep .cache/mapexp/osm_core.json (osm_fetch.py core, one
Overpass query). Outside the core that file is cut at the core box, so cells there had no roads or areas. This writes
.cache/v2/city/osm/o_<cx>_<cz>.json with the same selection as osm_fetch.query(), in the Overpass `out geom` layout
(ways: nodes [first, last] + geometry; multipolygon relations: outer/inner rings as members with geometry), so
build_overlay.geom_of and v2_draft.render read them unchanged. Default: every planned non-core cell without a file.
"""
import argparse
import glob
import json
import math
import os
import re
import time

import osmium

import v2_city as V
from v2_pbf_buildings import PBF_DIR, cell_rect, ring_geom

KEYS = ('highway', 'railway', 'landuse', 'leisure', 'natural', 'amenity', 'place', 'area:highway', 'man_made', 'aeroway')
RAIL = re.compile(r'^(rail|light_rail|tram|subway|narrow_gauge)$')
AM_WAY = re.compile(r'^(parking|grave_yard|school|university|hospital|place_of_worship)$')
AM_REL = re.compile(r'^(parking|grave_yard|university|hospital)$')
MAN = re.compile(r'^(pier|breakwater|quay|bridge)$')


def way_wanted(t):
    """osm_fetch.query() for ways."""
    return ('highway' in t or RAIL.match(t.get('railway', '')) or 'landuse' in t or 'leisure' in t or 'natural' in t
            or AM_WAY.match(t.get('amenity', '')) or t.get('place') == 'square' or 'area:highway' in t
            or MAN.match(t.get('man_made', '')) or 'aeroway' in t)


def rel_wanted(t):
    """osm_fetch.query() for relations, without the type=multipolygon test: libosmium areas drop the relation's type
    tag, so main() takes it from the relation object itself."""
    return 'landuse' in t or 'leisure' in t or 'natural' in t or AM_REL.match(t.get('amenity', ''))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--all', action='store_true')
    ap.add_argument('--also', default='')   # 'cx,cz;cx,cz' (a list flag would take negative numbers for options)
    a = ap.parse_args()
    od = V.CITY / 'osm'; od.mkdir(parents=True, exist_ok=True)
    cells = [c for c in V.cells_needed(V.windows_of([t for t, v in V.count_tiles().items() if v['g2']])) if not V.cell_in_core(*c)]
    if not a.all: cells = [c for c in cells if not (od / f'o_{c[0]}_{c[1]}.json').exists()]
    cells += [tuple(map(int, c.split(','))) for c in a.also.split(';') if c]
    if not cells: print('nothing to do'); return
    rects = {c: cell_rect(*c) for c in cells}
    W = min(r[0] for r in rects.values()); S = min(r[1] for r in rects.values())
    E = max(r[2] for r in rects.values()); N = max(r[3] for r in rects.values())
    pbf = sorted(glob.glob(str(PBF_DIR / 'turkey-*.osm.pbf')))[-1]
    print(f'{len(cells)} cells, bbox {W:.4f},{S:.4f} – {E:.4f},{N:.4f}, {pbf}', flush=True)
    out = {c: [] for c in cells}
    t0 = time.time(); nw = nr = bad = 0

    def put(lons, lats, el):
        bw, be, bs, bn = min(lons), max(lons), min(lats), max(lats)
        if be < W or bw > E or bn < S or bs > N: return 0
        hit = [c for c, (w, s, e, nn) in rects.items() if not (be < w or bw > e or bn < s or bs > nn)]
        for c in hit: out[c].append(el)
        return 1 if hit else 0

    fp = (osmium.FileProcessor(pbf).with_locations()
          .with_areas(osmium.filter.KeyFilter('landuse', 'leisure', 'natural', 'amenity'))
          .with_filter(osmium.filter.KeyFilter(*KEYS)))
    rtype, cand = {}, []   # relation id -> type tag; relation areas, resolved after the loop (order irrelevant)
    for o in fp:
        if o.is_relation(): rtype[o.id] = o.tags.get('type'); continue
        if o.is_way():
            t = dict(o.tags)
            if not way_wanted(t): continue
            try: g = [{'lat': round(n.lat, 7), 'lon': round(n.lon, 7)} for n in o.nodes]
            except osmium.InvalidLocationError: bad += 1; continue
            if len(g) < 2: continue
            nw += put([p['lon'] for p in g], [p['lat'] for p in g],
                      {'type': 'way', 'id': o.id, 'nodes': [o.nodes[0].ref, o.nodes[-1].ref], 'geometry': g, 'tags': t})
        elif o.is_area() and not o.from_way():
            t = dict(o.tags)
            if not rel_wanted(t): continue
            outers = list(o.outer_rings())
            lons = [nd.lon for r in outers for nd in r]; lats = [nd.lat for r in outers for nd in r]
            if not outers or max(lons) < W or min(lons) > E or max(lats) < S or min(lats) > N:
                continue
            mem = []
            for r in outers:
                mem.append({'type': 'way', 'role': 'outer', 'geometry': ring_geom(r)})
                for h in o.inner_rings(r): mem.append({'type': 'way', 'role': 'inner', 'geometry': ring_geom(h)})
            cand.append((lons, lats, {'type': 'relation', 'id': o.orig_id(), 'members': mem, 'tags': {**t, 'type': 'multipolygon'}}))
    if cand and not rtype: raise SystemExit('no relation objects reached the loop: relation areas cannot be typed')
    for lons, lats, el in cand:
        if rtype.get(el['id']) == 'multipolygon': nr += put(lons, lats, el)
    print(f'{len(cand)} relation areas in the bbox, {sum(rtype.get(e["id"]) != "multipolygon" for _, _, e in cand)} not type=multipolygon', flush=True)
    stamp = time.strftime('%Y-%m-%d', time.gmtime(math.floor(os.path.getmtime(pbf))))
    for c, els in out.items():
        f = od / f'o_{c[0]}_{c[1]}.json'; tmp = f.with_suffix('.tmp')
        tmp.write_text(json.dumps({'elements': els, 'source': 'geofabrik ' + os.path.basename(pbf), 'fetched': stamp}))
        tmp.replace(f)
        print(f'cell {c}: {len(els)} elements, {sum("highway" in e["tags"] for e in els)} highways', flush=True)
    print(f'{nw} ways, {nr} relations in {time.time() - t0:.0f} s; {bad} ways without locations skipped', flush=True)


if __name__ == '__main__':
    main()
