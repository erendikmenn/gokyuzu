"""Map v2, city scale: the sea / lake / pier geometry of the whole G2 plan from the Geofabrik Turkey extract (offline).

usage: .venv/bin/python tools/mapexp/v2_pbf_water.py [--extract] [--build] [--check-core]

Why: the G2 land mask becomes the in-game coastline (the terrain shader takes water from the tile alpha), and outside
the 8 km core the drafts only had the game's 32 m water mask (a stepped coast, ±16 m).

--extract  one pyosmium pass over data/ist/_cache/raw/osm/turkey-*.osm.pbf inside the plan bbox:
           natural=coastline ways (node order kept), water areas (natural=water, waterway=riverbank, water=*,
           landuse=reservoir|basin; multipolygons through the area handler), piers / breakwaters (man_made=pier|
           breakwater|groyne; areas and lines) -> .cache/v2/city/osm/water_raw.json (lon/lat).
--build    one global polygonisation (Fable: never per cell, so neighbouring cells cannot disagree): the coastline
           lines clipped to the plan box + the box outline -> faces; a face is sea by the OSM rule (water on the right
           of the coastline direction), votes from points just right / left of every coastline segment inside it.
           Faces without coastline votes (none expected) fall back to the majority of the game's 32 m mask; every
           disagreement between the two is logged. sea ∪ lakes (≥ 400 m²) − piers (areas; lines buffered 3 m)
           -> .cache/v2/city/osm/water.wkb (local metres) + water_log.json.
--check-core  compare the new mask with the 2 m core raster inside the core (coast shift statistics).
Rasterising: v2_city.pbf_water(X0, Z0, S, N).
"""
import argparse
import glob
import json
import math
import time

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import linemerge, polygonize, unary_union

from regions import ROOT, to_local
import v2_city as V

PBF_DIR = ROOT / 'data/ist/_cache/raw/osm'
RAW = V.CITY / 'osm' / 'water_raw.json'
OUT = V.CITY / 'osm' / 'water.wkb'
LOG = V.CITY / 'osm' / 'water_log.json'
VERSION = 'pbf-water-1'
LAKE_MIN = 400.0     # m²: smaller ponds stay land (draft colour noise otherwise)
PIER_W = 3.0         # m: half width for piers / breakwaters mapped as lines


def plan_box(pad=600.0):
    """Local-metre box of every cell draft the plan needs (cells + 64 m margin, + pad), and its lon/lat bbox."""
    cells = V.cells_needed(V.windows_of([t for t, v in V.count_tiles().items() if v['g2']]))
    x0 = min(c[0] for c in cells) * V.CELL - V.MARGIN - pad; z0 = min(c[1] for c in cells) * V.CELL - V.MARGIN - pad
    x1 = (max(c[0] for c in cells) + 1) * V.CELL + V.MARGIN + pad; z1 = (max(c[1] for c in cells) + 1) * V.CELL + V.MARGIN + pad
    from regions import to_lonlat
    pts = [to_lonlat(x, z) for x in (x0, x1) for z in (z0, z1)]
    return (x0, z0, x1, z1), (min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts))


def extract():
    import osmium
    (_, (W, S, E, N)) = plan_box()
    pbf = sorted(glob.glob(str(PBF_DIR / 'turkey-*.osm.pbf')))[-1]
    inside = lambda lons, lats: not (max(lons) < W or min(lons) > E or max(lats) < S or min(lats) > N)
    coast, lakes, piers_a, piers_l = [], [], [], []
    keys = osmium.filter.KeyFilter('natural', 'waterway', 'water', 'landuse', 'man_made')
    t0 = time.time()
    for o in osmium.FileProcessor(pbf).with_locations().with_areas(keys).with_filter(keys):
        t = dict(o.tags)
        if o.is_area():
            water = (t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or 'water' in t
                     or t.get('landuse') in ('reservoir', 'basin'))
            pier = t.get('man_made') in ('pier', 'breakwater', 'groyne')
            if not (water or pier): continue
            rings = []
            for r in o.outer_rings():
                outer = [(n.lon, n.lat) for n in r]
                rings.append({'outer': outer, 'inner': [[(n.lon, n.lat) for n in h] for h in o.inner_rings(r)]})
            if not rings or not inside([p[0] for rg in rings for p in rg['outer']], [p[1] for rg in rings for p in rg['outer']]): continue
            (piers_a if pier else lakes).append({'id': o.orig_id(), 'rel': not o.from_way(), 'rings': rings, 'tags': {k: t[k] for k in ('natural', 'water', 'waterway', 'man_made', 'name') if k in t}})
        elif o.is_way():
            if t.get('natural') == 'coastline' or (t.get('man_made') in ('pier', 'breakwater', 'groyne')):
                try: pts = [(n.lon, n.lat) for n in o.nodes]
                except Exception: continue
                if len(pts) < 2 or not inside([p[0] for p in pts], [p[1] for p in pts]): continue
                closed = o.nodes[0].ref == o.nodes[-1].ref
                if t.get('natural') == 'coastline': coast.append({'id': o.id, 'pts': pts})
                elif not closed: piers_l.append({'id': o.id, 'pts': pts})   # closed piers come back as areas
    RAW.parent.mkdir(parents=True, exist_ok=True)
    tmp = RAW.with_suffix('.tmp')
    tmp.write_text(json.dumps({'coast': coast, 'lakes': lakes, 'piers_a': piers_a, 'piers_l': piers_l,
                               'source': pbf.split('/')[-1], 'bbox': [W, S, E, N]}))
    tmp.replace(RAW)
    print(f'coastline ways {len(coast)}, water areas {len(lakes)}, pier areas {len(piers_a)}, pier lines {len(piers_l)} '
          f'in {time.time() - t0:.0f} s', flush=True)


def local_line(pts):
    return [to_local(lon, lat) for lon, lat in pts]


def build():
    raw = json.loads(RAW.read_text())
    (x0, z0, x1, z1), _ = plan_box()
    frame = box(x0, z0, x1, z1)
    lines = [LineString(local_line(c['pts'])) for c in raw['coast']]
    merged = linemerge(unary_union(lines))
    clipped = merged.intersection(frame)
    faces = list(polygonize(unary_union([clipped, frame.exterior])))
    print(f'{len(lines)} coastline ways, {len(faces)} faces', flush=True)
    # votes: OSM coastline has land on the left, water on the right, in lon/lat (east, north). Local z = -north, so in
    # (x, z) the water side is the LEFT normal of the direction.
    tree = shapely.STRtree(faces)
    sea_votes = np.zeros(len(faces)); land_votes = np.zeros(len(faces))
    for ln in lines:
        c = np.asarray(ln.coords)
        for a, b in zip(c[:-1], c[1:]):
            d = b - a; L = math.hypot(*d)
            if L < 2: continue
            m = (a + b) / 2; nl = np.array([-d[1], d[0]]) / L     # left normal in (x, z)
            for p, votes in ((m + nl * 1.0, sea_votes), (m - nl * 1.0, land_votes)):
                pt = Point(p)
                for k in tree.query(pt):
                    if faces[k].contains(pt): votes[k] += 1; break
    WR, RX, RZ = 32.0, -63488.0, -73728.0
    from PIL import Image
    wd = np.asarray(Image.open(V.ROOT / '.cache/v2/count/water_depth.png')).astype(np.int32)
    gm = ((wd[..., 0] > 0) | (wd[..., 1] > 0))

    def game_vote(f):
        xs = []
        for p in shapely.points(np.random.default_rng(1).uniform(f.bounds[:2], f.bounds[2:], (400, 2))):
            if f.contains(p):
                i, j = int((p.x - RX) / WR), int((p.y - RZ) / WR)
                if 0 <= j < gm.shape[0] and 0 <= i < gm.shape[1]: xs.append(gm[j, i])
        return float(np.mean(xs)) if xs else 0.5
    sea, log = [], []
    for k, f in enumerate(faces):
        g = game_vote(f) if f.area > 2e4 or sea_votes[k] + land_votes[k] == 0 else None
        if sea_votes[k] + land_votes[k] > 0:
            is_sea = sea_votes[k] > land_votes[k]
            tot = sea_votes[k] + land_votes[k]
            if min(sea_votes[k], land_votes[k]) / tot > 0.1 and tot >= 5:   # mixed votes: a broken / reversed way
                log.append({'face': k, 'area': round(f.area), 'mixed_votes': [int(sea_votes[k]), int(land_votes[k])],
                            'at': [round(c) for c in f.representative_point().coords[0]]})
            if g is not None and (g > 0.5) != is_sea and f.area > 5e4:
                log.append({'face': k, 'area': round(f.area), 'osm_sea': bool(is_sea), 'game_water': round(g, 2),
                            'votes': [int(sea_votes[k]), int(land_votes[k])], 'at': [round(c) for c in f.representative_point().coords[0]]})
        else:
            is_sea = g > 0.5
            log.append({'face': k, 'area': round(f.area), 'no_coast_votes': True, 'game_water': round(g, 2)})
        if is_sea: sea.append(f)

    def polys(items):
        out = []
        for it in items:
            for rg in it['rings']:
                try:
                    p = Polygon(local_line(rg['outer']), [local_line(h) for h in rg['inner'] if len(h) >= 4])
                    p = p if p.is_valid else p.buffer(0)
                    out.append(p)
                except Exception: pass
        return out
    lakes = [p for p in polys(raw['lakes']) if p.area >= LAKE_MIN]
    piers = polys(raw['piers_a']) + [LineString(local_line(l['pts'])).buffer(PIER_W, cap_style=2) for l in raw['piers_l']]
    water = unary_union(sea + lakes).difference(unary_union(piers)).intersection(frame)
    blob = shapely.to_wkb(water)
    import hashlib
    tw, tl = OUT.with_suffix('.tmp'), LOG.with_suffix('.tmp')
    tw.write_bytes(blob)
    tl.write_text(json.dumps({'version': VERSION, 'sha1': hashlib.sha1(blob).hexdigest()[:12], 'frame': [x0, z0, x1, z1],
                               'faces': len(faces), 'sea_faces': len(sea), 'lakes': len(lakes),
                               'piers': len(piers), 'disagreements': log}, indent=1))
    tl.replace(LOG); tw.replace(OUT)   # pbf_water() checks the wkb sha against the log: a read between the two renames fails loudly
    print(f'sea faces {len(sea)}, lakes {len(lakes)}, piers {len(piers)}, water area {water.area / 1e6:.1f} km², '
          f'{len(log)} logged disagreements / unvoted faces', flush=True)


def check_core():
    """New mask vs the 2 m core raster in the core region (8 km), at 2 m."""
    import v2_draft
    from regions import REGIONS
    cx0, cz0, csx, csz, _ = REGIONS['core']
    N = int(csx / 2)
    core = v2_draft.core_water(cx0, cz0, csx, csz, N)
    new = V.pbf_water(cx0, cz0, csx, N)
    from scipy import ndimage
    diff = core ^ new
    # coast shift: distance from each new coast pixel to the core coast
    ce = core ^ ndimage.binary_erosion(core); ne = new ^ ndimage.binary_erosion(new)
    dist = ndimage.distance_transform_edt(~ce) * 2.0
    d = dist[ne]
    print(f'core 8 km at 2 m: differing pixels {diff.mean() * 100:.2f}%, coast shift median {np.median(d):.1f} m, '
          f'p90 {np.percentile(d, 90):.1f} m, p99 {np.percentile(d, 99):.1f} m', flush=True)
    from PIL import Image
    v = np.zeros(core.shape + (3,), np.uint8); v[core & new] = (40, 64, 80); v[core & ~new] = (255, 0, 0); v[~core & new] = (0, 160, 255)
    Image.fromarray(v).save(V.CITY / 'review' / 'water_core_check.png')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--extract', action='store_true'); ap.add_argument('--build', action='store_true')
    ap.add_argument('--check-core', action='store_true')
    a = ap.parse_args()
    if a.extract: extract()
    if a.build: build()
    if a.check_core: check_core()


if __name__ == '__main__':
    main()
