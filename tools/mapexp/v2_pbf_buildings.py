"""Map v2, city scale: OSM buildings per 2 km draft cell from the Geofabrik Turkey extract (offline, no Overpass).

usage: .venv/bin/python tools/mapexp/v2_pbf_buildings.py [--all | --cells cx,cz ...]

Reads data/ist/_cache/raw/osm/turkey-*.osm.pbf (the copy terrain_osm.py also uses; gitignored) with pyosmium,
assembles building areas (closed ways and multipolygon relations, the same selection as the Overpass query in
v2_city.overpass_buildings) and writes .cache/v2/city/osm/p_<cx>_<cz>.json in the Overpass `out geom` layout
(ways: nodes [first, last] + geometry; relations: outer/inner members with geometry), so build_overlay.geom_of and
v2_draft.render read them unchanged. A building goes to every cell whose query rectangle (cell + 64 m margin + 60 m)
its bounding box touches. Default: the cells of all planned windows that have no building file yet.
"""
import argparse
import glob
import json
import math
import time

import osmium

from regions import ROOT, to_lonlat
import v2_city as V

PBF_DIR = ROOT / 'data/ist/_cache/raw/osm'


def cell_rect(cx, cz):
    """Lon/lat rectangle of a cell's building query (the same one overpass_buildings asks Overpass for)."""
    x0, z0 = cx * V.CELL - V.MARGIN - 60, cz * V.CELL - V.MARGIN - 60
    x1, z1 = x0 + V.CELL + 2 * V.MARGIN + 120, z0 + V.CELL + 2 * V.MARGIN + 120
    pts = [to_lonlat(x, z) for x in (x0, x1) for z in (z0, z1)]
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)


def ring_geom(ring):
    return [{'lat': round(n.lat, 7), 'lon': round(n.lon, 7)} for n in ring]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--all', action='store_true')       # every planned cell, even those with a building file
    ap.add_argument('--cells', nargs='*', default=[])
    a = ap.parse_args()
    od = V.CITY / 'osm'; od.mkdir(parents=True, exist_ok=True)
    if a.cells: cells = [tuple(map(int, c.split(','))) for c in a.cells]
    else:
        wins = V.windows_of([t for t, v in V.count_tiles().items() if v['g2']])
        cells = sorted({c for w in wins for c in V.cells_of_rect(w[0] * V.SM, w[1] * V.SM, w[0] * V.SM + V.WM, w[1] * V.SM + V.WM)})
        if not a.all: cells = [c for c in cells if not (od / f'b_{c[0]}_{c[1]}.json').exists() and not (od / f'p_{c[0]}_{c[1]}.json').exists()]
    if not cells: print('nothing to do'); return
    rects = {c: cell_rect(*c) for c in cells}
    W = min(r[0] for r in rects.values()); S = min(r[1] for r in rects.values())
    E = max(r[2] for r in rects.values()); N = max(r[3] for r in rects.values())
    pbf = sorted(glob.glob(str(PBF_DIR / 'turkey-*.osm.pbf')))[-1]
    print(f'{len(cells)} cells, bbox {W:.4f},{S:.4f} – {E:.4f},{N:.4f}, {pbf}', flush=True)
    out = {c: [] for c in cells}
    t0 = time.time(); n = 0; skipped = 0
    fp = (osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter('building'))
          .with_filter(osmium.filter.KeyFilter('building')))
    for o in fp:
        if not o.is_area(): continue
        tags = dict(o.tags)
        if 'building' not in tags: continue
        rel = not o.from_way()
        if rel and 'boundary' in tags: continue   # osmium also builds type=boundary areas; Overpass asked multipolygon only
        outers = list(o.outer_rings())
        if not outers: skipped += 1; continue      # invalid ring (self-intersecting way): osmium builds no area
        lons = [nd.lon for r in outers for nd in r]; lats = [nd.lat for r in outers for nd in r]
        bw, be, bs, bn = min(lons), max(lons), min(lats), max(lats)
        if be < W or bw > E or bn < S or bs > N: continue
        hit = [c for c, (w, s, e, nn) in rects.items() if not (be < w or bw > e or bn < s or bs > nn)]
        if not hit: continue
        oid = o.orig_id()
        if not rel and len(outers) == 1:
            r = outers[0]
            el = {'type': 'way', 'id': oid, 'nodes': [r[0].ref, r[-1].ref], 'geometry': ring_geom(r), 'tags': tags}
        else:
            mem = []
            for r in outers:
                mem.append({'type': 'way', 'role': 'outer', 'geometry': ring_geom(r)})
                for h in o.inner_rings(r): mem.append({'type': 'way', 'role': 'inner', 'geometry': ring_geom(h)})
            el = {'type': 'relation', 'id': oid, 'members': mem, 'tags': tags}
        for c in hit: out[c].append(el)
        n += 1
    stamp = time.strftime('%Y-%m-%d', time.gmtime(math.floor(__import__('os').path.getmtime(pbf))))
    for c, els in out.items():
        f = od / f'p_{c[0]}_{c[1]}.json'; tmp = f.with_suffix('.tmp')
        tmp.write_text(json.dumps({'elements': els, 'source': 'geofabrik ' + __import__('os').path.basename(pbf), 'fetched': stamp}))
        tmp.replace(f)
        print(f'cell {c}: {len(els)} buildings', flush=True)
    print(f'{n} buildings in {time.time() - t0:.0f} s; {skipped} building areas without a valid outer ring skipped', flush=True)


if __name__ == '__main__':
    main()
