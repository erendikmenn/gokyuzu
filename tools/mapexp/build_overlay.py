"""Bake the map-experiment overlay of one test region from its cached OSM extract (tools/mapexp/osm_fetch.py).

usage: .venv/bin/python tools/mapexp/build_overlay.py core|ltfm
Output: assets/ist/_exp/overlay/<name>.png (RGBA8, row 0 = north, texel (i, j) = [x0 + i*res, +res] × [z0 + j*res, +res])
  + <name>.json (extent, encoding, class names, byte sizes):
  R = ground class (nearest; ids in CLASSES)
  G = signed distance to the road edge, 128 + 8·d (d in m, negative on the asphalt, ±16 m)
  B = signed distance to the coastline, 128 + 4·d (d in m, positive on land, ±32 m)
  A = road class under the texel (nearest; ROAD_CLASS ids, 0 = no road)
Distances are computed at res/2 and averaged down, so edges sit at sub-texel precision.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely.geometry import LineString, Polygon, MultiPolygon, box, Point
from shapely.ops import polygonize, unary_union, linemerge

from regions import CACHE, OUT, REGIONS, to_local

CLASSES = {
    0: 'none', 1: 'residential', 2: 'commercial', 3: 'industrial', 4: 'grass_park', 5: 'forest_scrub', 6: 'cemetery',
    7: 'square_paving', 8: 'parking', 9: 'railway', 10: 'sports', 11: 'sand', 12: 'bare_construction', 13: 'farmland',
    14: 'pier_quay', 15: 'aeroway', 16: 'institutional',
}
ROAD_CLASS = {1: 'motorway_trunk', 2: 'primary_secondary', 3: 'minor', 4: 'service', 5: 'pedestrian_path'}
ROAD = {   # highway → (road class id, default width m)
    'motorway': (1, 24), 'trunk': (1, 20), 'motorway_link': (1, 8), 'trunk_link': (1, 8),
    'primary': (2, 15), 'secondary': (2, 12), 'primary_link': (2, 7), 'secondary_link': (2, 7),
    'tertiary': (3, 9), 'tertiary_link': (3, 6), 'residential': (3, 6.5), 'unclassified': (3, 6), 'living_street': (3, 5),
    'service': (4, 4), 'pedestrian': (5, 5), 'footway': (5, 2.5), 'path': (5, 2), 'steps': (5, 3), 'cycleway': (5, 2.5),
    'track': (4, 3),
}


def area_class(t):
    lu, le, na, am = t.get('landuse'), t.get('leisure'), t.get('natural'), t.get('amenity')
    if t.get('aeroway') in ('runway', 'taxiway', 'apron', 'aerodrome'): return 15 if t.get('aeroway') != 'aerodrome' else None
    if t.get('man_made') in ('pier', 'quay', 'breakwater'): return 14
    if t.get('place') == 'square' or 'area:highway' in t or (t.get('highway') == 'pedestrian' and t.get('area') == 'yes'): return 7
    if am == 'parking' or lu == 'garages': return 8
    if lu == 'cemetery' or am == 'grave_yard': return 6
    if le in ('pitch', 'golf_course'): return 10   # stadium / sports_centre outlines are mostly stands and halls
    if na in ('beach', 'sand') : return 11
    if lu in ('forest',) or na in ('wood', 'scrub', 'heath'): return 5
    if lu in ('grass', 'meadow', 'village_green', 'recreation_ground', 'flowerbed') or le in ('park', 'garden', 'playground', 'dog_park') or na == 'grassland': return 4
    if am in ('school', 'university', 'hospital', 'place_of_worship') or lu in ('education', 'religious'): return 16
    if lu in ('farmland', 'orchard', 'allotments', 'vineyard', 'plant_nursery', 'greenhouse_horticulture'): return 13
    if lu in ('construction', 'brownfield', 'greenfield', 'landfill', 'quarry'): return 12
    if lu in ('industrial', 'railway', 'port', 'depot'): return 3
    if lu in ('commercial', 'retail'): return 2
    if lu in ('residential',): return 1
    return None


ORDER = [1, 2, 3, 13, 12, 16, 15, 4, 5, 6, 10, 11, 8, 7, 14]   # draw order (later wins)


def signed_dist(mask, px, inside_negative):
    """Signed distance (m) to the mask edge, measured to the pixel boundary (EDT counts to the next pixel centre: -0.5 px
    on each side, so the slope across the edge is right)."""
    d_out = ndimage.distance_transform_edt(~mask).astype(np.float32)
    d_in = ndimage.distance_transform_edt(mask).astype(np.float32)
    sd = np.where(mask, -(d_in - 0.5), d_out - 0.5) * px
    return sd if inside_negative else -sd


def geom_of(el):
    """Shapely geometry (local metres) of an Overpass 'out geom' element, or None."""
    if el['type'] == 'way':
        g = el.get('geometry')
        if not g or len(g) < 2: return None
        pts = [to_local(p['lon'], p['lat']) for p in g]
        if el['nodes'][0] == el['nodes'][-1] and len(pts) >= 4:
            p = Polygon(pts)
            return p if p.is_valid else p.buffer(0)
        return LineString(pts)
    if el['type'] == 'relation':
        outer, inner = [], []
        for m in el.get('members', []):
            if m.get('type') != 'way' or not m.get('geometry'): continue
            ls = LineString([to_local(p['lon'], p['lat']) for p in m['geometry']])
            (inner if m.get('role') == 'inner' else outer).append(ls)
        polys = list(polygonize(unary_union(outer)))
        if not polys: return None
        g = unary_union(polys)
        holes = list(polygonize(unary_union(inner))) if inner else []
        if holes: g = g.difference(unary_union(holes))
        return g
    return None


def main():
    name = sys.argv[1]
    x0, z0, sx, sz, res = REGIONS[name]
    W, H = int(sx / res), int(sz / res)
    SS = 2                                    # distance fields at res / SS
    els = json.loads((CACHE / f'osm_{name}.json').read_text())['elements']
    region = box(x0 - 400, z0 - 400, x0 + sx + 400, z0 + sz + 400)

    def px(coords, s=1):
        return [((x - x0) / res * s, (z - z0) / res * s) for x, z in coords]

    def polys_of(g):
        if g is None or g.is_empty: return []
        if isinstance(g, Polygon): return [g]
        if isinstance(g, MultiPolygon): return list(g.geoms)
        return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]

    def fill(draw, poly, val, s=1, hole_val=None):
        draw.polygon(px(poly.exterior.coords, s), fill=val)
        if hole_val is not None:
            for r in poly.interiors: draw.polygon(px(r.coords, s), fill=hole_val)

    # ---- ground classes (R) ----
    areas = {c: [] for c in ORDER}
    roads, rails, coast, water, piers = [], [], [], [], []
    for el in els:
        t = el.get('tags', {})
        g = geom_of(el)
        if g is None or not g.intersects(region): continue
        if t.get('natural') == 'coastline' and el['type'] == 'way':
            coast.append(LineString(g.exterior.coords) if isinstance(g, Polygon) else g); continue
        # sewage basins keep their ground: drawn with the sea shader they read as swimming pools (Ataköy, 05 take-off)
        if (t.get('natural') == 'water' or t.get('waterway') == 'riverbank') and t.get('water') != 'wastewater':
            water += polys_of(g); continue
        hw = t.get('highway')
        if hw in ROAD and isinstance(g, LineString) and t.get('area') != 'yes':
            if t.get('tunnel') in ('yes', 'building_passage') or t.get('covered') == 'yes' or str(t.get('layer', '0')).startswith('-'): continue
            if t.get('footway') in ('sidewalk', 'crossing'): continue   # drawn along the carriageway: would widen it
            rc, w = ROAD[hw]
            oneway = t.get('oneway') in ('yes', '1', '-1')
            if oneway and rc <= 2: w = w * 0.55   # dual carriageways are two one-way ways in OSM
            try:
                if 'width' in t: w = float(''.join(ch for ch in t['width'].split()[0].replace(',', '.') if ch.isdigit() or ch == '.'))
                elif 'lanes' in t and rc <= 3: w = int(t['lanes'].split(';')[0]) * 3.5 + (1.0 if oneway else 2.0)
            except ValueError:
                pass
            roads.append((rc, min(w, 40.0), g)); continue
        if 'railway' in t and isinstance(g, LineString):
            if t.get('tunnel') == 'yes' or t['railway'] not in ('rail', 'light_rail'): continue   # trams run in the street
            rails.append(g); continue
        if t.get('man_made') in ('pier', 'breakwater', 'quay'):
            if isinstance(g, LineString):
                try: pw = float(str(t.get('width', '4')).split()[0].replace(',', '.'))
                except ValueError: pw = 4.0
                piers.append(g.buffer(pw / 2, cap_style='flat'))
            else: piers += polys_of(g)
        c = area_class(t)
        if c is None: continue
        if isinstance(g, LineString):
            if c == 7 or c == 14: continue
            continue
        areas[c] += polys_of(g)

    cls = Image.new('L', (W, H), 0)
    dr = ImageDraw.Draw(cls)
    for c in ORDER:
        for p in sorted(areas[c], key=lambda p: -p.area):   # big first, small (nested) last
            fill(dr, p, c, hole_val=None)
    for r in rails:
        dr.line(px(r.coords), fill=9, width=max(1, round(7 / res)))
    for p in piers: fill(dr, p, 14)
    cls = np.array(cls)

    # ---- roads (G, A) ----
    S = SS
    rmask = Image.new('1', (W * S, H * S), 0); rd = ImageDraw.Draw(rmask)
    rcls = Image.new('L', (W, H), 0); rcd = ImageDraw.Draw(rcls)
    for rc, w, g in sorted(roads, key=lambda r: -r[0]):   # minor first, majors on top
        rd.line(px(g.coords, S), fill=1, width=max(1, round(w / res * S)), joint='curve')
        rcd.line(px(g.coords), fill=rc, width=max(1, round((w + 3) / res)), joint='curve')   # +3 m: sidewalk band keeps the class
        r = w / 2 / res * S
        for x, y in px(g.coords, S)[::1]:
            rd.ellipse([x - r, y - r, x + r, y + r], fill=1)
    rm = np.array(rmask, dtype=bool)
    sd = signed_dist(rm, res / S, inside_negative=True)
    sd = sd.reshape(H, S, W, S).mean(axis=(1, 3))
    G = np.clip(np.round(128 + sd * 8), 0, 255).astype(np.uint8)
    A = np.array(rcls)
    del rm

    # ---- coastline (B) ----
    frame = box(x0, z0, x0 + sx, z0 + sz)
    merged = unary_union(coast) if coast else None
    if merged is not None and merged.geom_type != 'LineString':   # (linemerge refuses a single line: ltfj has one coast way)
        merged = linemerge(merged)
    lines = [merged] if isinstance(merged, LineString) else list(getattr(merged, 'geoms', []))
    land = None
    if lines:
        faces = list(polygonize(unary_union([frame.exterior] + [l.intersection(frame) for l in lines])))
        segs = []
        for l in lines:
            c = list(l.coords)
            segs += [(c[i], c[i + 1]) for i in range(len(c) - 1)]
        sa = np.array([[a[0], a[1], b[0], b[1]] for a, b in segs])
        def is_land(face):
            votes = 0
            for p in [face.representative_point()] + [face.exterior.interpolate(f, normalized=True) for f in (0.13, 0.37, 0.61, 0.89)]:
                q = face.representative_point() if p.distance(face.representative_point()) == 0 else Point((p.x * 0.97 + face.representative_point().x * 0.03), (p.y * 0.97 + face.representative_point().y * 0.03))
                ax, az, bx, bz = sa.T
                dx, dz = bx - ax, bz - az
                tt = np.clip(((q.x - ax) * dx + (q.y - az) * dz) / np.maximum(dx * dx + dz * dz, 1e-9), 0, 1)
                d2 = (ax + tt * dx - q.x) ** 2 + (az + tt * dz - q.y) ** 2
                k = int(np.argmin(d2))
                cross = dx[k] * (q.y - az[k]) - dz[k] * (q.x - ax[k])
                # OSM coastline: land on the LEFT of the way direction (lon/lat). Local z = -north mirrors the frame, so
                # left in lon/lat = right in (x, z); with this cross convention land gives cross < 0 (checked on the core preview)
                votes += 1 if cross < 0 else -1
            return votes > 0
        land = unary_union([f for f in faces if is_land(f)])
    else:
        land = frame
    if piers: land = unary_union([land] + [p.intersection(frame) for p in piers])
    if water: land = land.difference(unary_union(water))
    cm = Image.new('1', (W * S, H * S), 0); cd = ImageDraw.Draw(cm)
    for p in polys_of(land):
        cd.polygon(px(p.exterior.coords, S), fill=1)
        for r in p.interiors: cd.polygon(px(r.coords, S), fill=0)
    cmk = np.array(cm, dtype=bool)
    sdc = signed_dist(cmk, res / S, inside_negative=False)
    sdc = sdc.reshape(H, S, W, S).mean(axis=(1, 3))
    B = np.clip(np.round(128 + sdc * 4), 0, 255).astype(np.uint8)
    land_frac = float(cmk.mean())
    del cmk

    OUT.mkdir(parents=True, exist_ok=True)
    rgba = np.dstack([cls, G, B, A]).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(OUT / f'{name}.png', optimize=True)
    # debug previews (not loaded by the game)
    pal = np.array([[0, 0, 0], [200, 180, 160], [220, 160, 160], [170, 160, 190], [120, 200, 100], [40, 110, 50], [90, 120, 90],
                    [235, 225, 200], [120, 120, 130], [140, 100, 80], [80, 170, 120], [240, 220, 150], [180, 150, 110],
                    [210, 210, 120], [200, 200, 200], [60, 60, 60], [230, 200, 230]] + [[255, 0, 255]] * 240, np.uint8)
    prev = pal[cls]
    prev[G < 128] = [40, 40, 45]
    prev[B < 128] = [30, 70, 110]
    Image.fromarray(prev).resize((W // 2, H // 2), Image.NEAREST).save(OUT / f'{name}_preview.png')
    size = (OUT / f'{name}.png').stat().st_size
    meta = {
        'name': name, 'x0': x0, 'z0': z0, 'sizeX': sx, 'sizeZ': sz, 'res': res, 'width': W, 'height': H,
        'encoding': {'R': 'ground class (nearest)', 'G': 'road edge signed distance 128 + 8*d (m, <0 asphalt)',
                     'B': 'coast signed distance 128 + 4*d (m, >0 land)', 'A': 'road class (nearest)'},
        'classes': CLASSES, 'roadClasses': ROAD_CLASS, 'bytes': size, 'bytesPerKm2': round(size / (sx * sz / 1e6)),
        'counts': {'roads': len(roads), 'rails': len(rails), 'coastWays': len(coast), 'water': len(water), 'piers': len(piers),
                   'areas': {CLASSES[c]: len(v) for c, v in areas.items()}},
        'landFraction': round(land_frac, 3),
        'source': '© OpenStreetMap contributors (ODbL), Overpass API',
    }
    (OUT / f'{name}.json').write_text(json.dumps(meta, indent=1))
    print(json.dumps({k: meta[k] for k in ('name', 'width', 'height', 'bytes', 'bytesPerKm2', 'counts', 'landFraction')}))


if __name__ == '__main__':
    main()
