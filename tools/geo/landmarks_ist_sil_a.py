"""İstanbul A-group unique silhouettes: frames, footprints and ground heights for blender/landmarks_ist/silhouettes_a.py.

Reads the sa_* OSM cut-outs (tools/geo/landmarks_ist_pbf.py --only sa_..., from the Geofabrik extract, offline) and the
ground heights of the game's own terrain (terrain_hz_sampler.HzDem; the Copernicus cache of landmarks_ist_layout.py is
used instead when present). Writes
  blender/landmarks_ist/layout_sil_a.json   sites: origin {x, z}, heading, buildings (model frame, OSM tags, design
                                            ground g), site-specific extras (walls, towers, line, parts)
  data/ist/landmarks-exclude-a.json         OSM ids + zones these models replace (NOT applied to the live city: the
                                            models load only with ?lm=a; merge into landmarks-exclude.json when they go
                                            live); only these ids are set, the A-group mosque entries are kept
Separate from layout.json / landmarks-exclude.json so the A group merges without touching the live landmarks.
Usage:  GEO_REGION=ist .venv/bin/python tools/geo/landmarks_ist_sil_a.py
Model frame (Blender): +X = right, +Y = forward (heading), +Z = up; heading 0 = model +Y toward local −z (north).
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geo import DATA_DIR, ROOT, REGION_ID, lonlat_to_local  # noqa: E402
from landmarks_ist_layout import (load, pts_of, osm_id, centroid, area, heading_of, poly_model, num, zone_of,  # noqa: E402
                                  find, DEM_DIR)

OUT = os.path.join(ROOT, 'blender', 'landmarks_ist', 'layout_sil_a.json')
EXCL = os.path.join(DATA_DIR, 'landmarks-exclude-a.json')


def dem_():
    import glob
    if glob.glob(os.path.join(DEM_DIR, 'Copernicus_DSM_COG_10_*_DEM.tif')):
        from landmarks_ist_layout import Dem
        return Dem()
    from terrain_hz_sampler import HzDem
    return HzDem()


def ground_min(dem, P):
    c = centroid(P)
    return round(min(dem.local(x, z) for x, z in list(P) + [c]), 1)


def bld(dem, e, o, h, extra=None):
    t = e.get('tags', {})
    P = pts_of(e)
    d = {'id': osm_id(e), 'name': t.get('name', ''), 'poly': poly_model(o, h, P), 'height': num(t.get('height')),
         'min_height': num(t.get('min_height')), 'levels': num(t.get('building:levels')), 'kind': t.get('building') or t.get('building:part'),
         'roof': t.get('roof:shape'), 'g': ground_min(dem, P), 'area': round(area(P[:-1] if P[0] == P[-1] else P), 1)}
    if extra:
        d.update(extra)
    return d


def frame_of(P, prefer=None):
    """Origin = centre of the minimum rotated rectangle, heading along its long side (prefer: unit vector the long
    axis should point to, else east-ish)."""
    from shapely.geometry import Polygon
    mrr = list(Polygon(P).minimum_rotated_rectangle.exterior.coords)[:4]
    e0 = np.array(mrr[1]) - np.array(mrr[0])
    e1 = np.array(mrr[2]) - np.array(mrr[1])
    v = e0 if np.linalg.norm(e0) >= np.linalg.norm(e1) else e1
    pref = np.array(prefer if prefer is not None else (1.0, 0.0))
    if np.dot(v, pref) < 0:
        v = -v
    c = np.mean(np.array(mrr), axis=0)
    return (float(c[0]), float(c[1])), heading_of(v[0], v[1]), float(np.linalg.norm(v)), float(min(np.linalg.norm(e0), np.linalg.norm(e1)))


def rnd(o):
    return {'x': round(o[0], 2), 'z': round(o[1], 2)}


def line_pts(dem, o, P, gmin=None):
    """[[x, y, g], ...] model-frame points (heading 0) with design ground (≥ gmin)."""
    out = []
    for x, z in P:
        g = dem.local(x, z)
        if gmin is not None:
            g = max(g, gmin)
        out.append([round(x - o[0], 2), round(-(z - o[1]), 2), round(g, 1)])
    return out


def wall_line(e):
    """World centreline of a wall way: the way itself, or the centreline of a sliver area (area=yes city_wall)."""
    from shapely.geometry import LineString
    from landmarks_ist_layout import sliver_centreline
    P = pts_of(e)
    closed = len(P) > 3 and np.allclose(P[0], P[-1])
    C = sliver_centreline(P, 2.0) if closed else np.array(P, float)
    return [tuple(map(float, p)) for p in LineString(C).simplify(0.6).coords]


# ------------------------------------------------------------------------------------------------ group 1: Boğaz
def g1_sites(dem):
    S = {}
    # Beylerbeyi Sarayı: main block + the two sea pavilions (sahil köşkleri; OSM ways without a building tag)
    els = load('sa_beylerbeyi')
    ids = ['w61736367', 'w61736405', 'w61736406']
    o = centroid(pts_of(find(els, ids[0])))
    bl = [bld(dem, find(els, i), o, 0.0) for i in ids]
    for b in bl:
        b['g'] = max(b['g'], 1.5)
    S['beylerbeyi_sarayi'] = {'name': 'Beylerbeyi Sarayı', 'origin': rnd(o), 'heading': 0.0, 'buildings': bl,
                              'osm': ids, 'zones': [zone_of(pts_of(find(els, i)), 1.5) for i in ids]}
    # Çırağan Sarayı: palace block, the bridge over Çırağan Caddesi to Yıldız (Geçidi) and the high garden wall
    els = load('sa_ciragan')
    ids = ['w498861861', 'w895150392']
    o = centroid(pts_of(find(els, ids[0])))
    bl = [bld(dem, find(els, i), o, 0.0) for i in ids]
    for b in bl:
        b['g'] = max(b['g'], 1.5)
    wall = line_pts(dem, o, pts_of(find(els, 'w1194327356')), 1.5)
    S['ciragan_sarayi'] = {'name': 'Çırağan Sarayı', 'origin': rnd(o), 'heading': 0.0, 'buildings': bl, 'wall': wall,
                           'osm': ids + ['w1194327356'], 'zones': [zone_of(pts_of(find(els, i)), 1.5) for i in ids]}
    # Kuleli Askerî Lisesi: courtyard block (multipolygon: outer + courtyard); the sea (Boğaz) is to the west
    els = load('sa_kuleli')
    r = find(els, 'r4465498')
    outer = [lonlat_to_local(g['lon'], g['lat']) for g in r['rings'][0]['outer']]
    inner = [lonlat_to_local(g['lon'], g['lat']) for g in r['rings'][0]['inner'][0]]
    o = centroid(outer)
    S['kuleli'] = {'name': 'Kuleli Askerî Lisesi', 'origin': rnd(o), 'heading': 0.0,
                   'outer': poly_model(o, 0.0, outer), 'inner': poly_model(o, 0.0, inner),
                   'g': max(1.5, ground_min(dem, outer)), 'osm': ['r4465498'], 'zones': [zone_of(outer, 2.0)]}
    # Anadolu Hisarı: the keep (OSM castle relation = the keep's outline), the walls (city_wall slivers) and the
    # defensive tower (OSM height 20)
    els = load('sa_anadolu_hisari')
    keep = find(els, 'r13234926')
    kp = [lonlat_to_local(g['lon'], g['lat']) for g in keep['rings'][0]['outer']]
    o = centroid(kp)
    walls = []
    for i in ('w984747659', 'w984747662', 'w984747663', 'w984747665', 'w984747668'):
        walls.append({'id': i, 'pts': line_pts(dem, o, wall_line(find(els, i)), 1.0)})
    tw = find(els, 'w984747661')
    S['anadolu_hisari'] = {'name': 'Anadolu Hisarı', 'origin': rnd(o), 'heading': 0.0,
                           'keep': {'poly': poly_model(o, 0.0, kp), 'g': max(1.0, ground_min(dem, kp))},
                           'walls': walls, 'towers': [bld(dem, tw, o, 0.0)],
                           'osm': ['r13234926', 'w984747661'], 'zones': [zone_of(kp, 1.5), zone_of(pts_of(tw), 1.5)]}
    # Küçüksu Kasrı: one block (15 × 27 m), the sea (Boğaz) to the west
    els = load('sa_kucuksu')
    k = find(els, 'w230687140')
    P = pts_of(k)
    o = centroid(P)
    S['kucuksu_kasri'] = {'name': 'Küçüksu Kasrı', 'origin': rnd(o), 'heading': 0.0, 'outline': poly_model(o, 0.0, P),
                          'g': ground_min(dem, P), 'osm': ['w230687140'], 'zones': [zone_of(P, 2.0)]}
    return S


# ------------------------------------------------------------------------------------------------ group 2: Üsküdar / Galata
def g2_sites(dem):
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    S = {}
    # Selimiye Kışlası: OSM maps the courtyard block as two ways (the U of three wings + the north wing); the frame is
    # the minimum rotated rectangle of their union, each corner with its own ground (the site slopes to the sea, west)
    els = load('sa_selimiye')
    ids = ['w324885622', 'w324885621']
    U = unary_union([Polygon(pts_of(find(els, i))).buffer(3.0) for i in ids]).buffer(-3.0)
    if U.geom_type != "Polygon":
        U = max(U.geoms, key=lambda q: q.area)
    mrr = [tuple(map(float, p)) for p in U.minimum_rotated_rectangle.exterior.coords][:4]
    o = centroid(mrr)
    S['selimiye_kislasi'] = {'name': 'Selimiye Kışlası', 'origin': rnd(o), 'heading': 0.0,
                             'corners': [[round(x - o[0], 2), round(-(z - o[1]), 2), round(max(dem.local(x, z), 1.5), 1)]
                                         for x, z in mrr],
                             'outline': poly_model(o, 0.0, [tuple(map(float, p)) for p in U.exterior.coords][:-1]),
                             'g': round(max(1.5, min(dem.local(x, z) for x, z in mrr)), 1),
                             'osm': ids, 'zones': [zone_of(mrr + [mrr[0]], 3.0)]}   # the whole rectangle: the courtyard too
    # Galataport: the historic hero buildings (Paket Postanesi, Karaköy / Galata Yolcu Salonu, the Antrepo, İstanbul
    # Modern, Tophane Saat Kulesi) and the low new blocks over the underground cruise terminal, quay side g ≥ 1.5
    els = load('sa_galataport')
    roles = {'w343046399': 'paket', 'w165483852': 'yolcu', 'w568515531': 'antrepo', 'w1017910432': 'modern',
             'w1154598414': 'saat'}
    low = ['w1017910428', 'w1017910429', 'w1017910430', 'w1017910431', 'w1017910420', 'w791102202', 'w343046396',
           'w1123169403', 'w1123169404', 'w1123169405', 'w1444463640']
    o = centroid(pts_of(find(els, 'w343046399')))
    bl = [bld(dem, find(els, i), o, 0.0, {'role': roles.get(i, 'low')}) for i in list(roles) + low]
    for b in bl:
        b['g'] = max(b['g'], 1.5)
    S['galataport'] = {'name': 'Galataport', 'origin': rnd(o), 'heading': 0.0, 'buildings': bl,
                       'osm': list(roles) + low, 'zones': [zone_of(pts_of(find(els, i)), 1.5) for i in list(roles) + low]}
    # Fener Rum Lisesi (Kırmızı Mektep): one outline on the slope above the Haliç (terrain base, z = 0 at the lowest
    # ground; OSM height 40 = the dome top over the downhill foot)
    els = load('sa_fener')
    k = find(els, 'w330352317')
    P = pts_of(k)
    o = centroid(P)
    S['fener_rum_lisesi'] = {'name': 'Fener Rum Lisesi', 'origin': rnd(o), 'heading': 0.0, 'outline': poly_model(o, 0.0, P),
                             'g': ground_min(dem, P), 'g_max': round(max(dem.local(x, z) for x, z in P), 1),
                             'height': num(k['tags'].get('height')), 'osm': ['w330352317'], 'zones': [zone_of(P, 2.0)]}
    return S


# ------------------------------------------------------------------------------------------------ group 3: Tarihi Yarımada
def resample(P, step):
    """Points every `step` m along a polyline (ends kept)."""
    P = [np.array(p, float) for p in P]
    out = [P[0]]
    for a, c in zip(P[:-1], P[1:]):
        L = float(np.hypot(*(c - a)))
        k = max(1, int(round(L / step)))
        out += [a + (c - a) * (i / k) for i in range(1, k + 1)]
    return [tuple(map(float, p)) for p in out]


def g3_sites(dem):
    S = {}
    # Aya İrini: the church outline (multipolygon with the atrium court) + the OSM Simple-3D parts
    els = load('sa_aya_irini')
    r = find(els, 'r4742554')
    outer = [lonlat_to_local(g['lon'], g['lat']) for g in r['rings'][0]['outer']]
    inner = [lonlat_to_local(g['lon'], g['lat']) for g in r['rings'][0]['inner'][0]]
    o = centroid(outer)
    g = ground_min(dem, outer)
    parts = {'base': 'w776243843', 'arm_w': 'w776243841', 'arm_e': 'w776243842', 'dome_w': 'w776243839',
             'dome_e': 'w776243840'}
    S['aya_irini'] = {'name': 'Aya İrini', 'origin': rnd(o), 'heading': 0.0, 'g': g,
                      'outer': poly_model(o, 0.0, outer), 'inner': poly_model(o, 0.0, inner),
                      'parts': {k: bld(dem, find(els, i), o, 0.0) for k, i in parts.items()},
                      'osm': ['r4742554'] + list(parts.values()), 'zones': [zone_of(outer, 1.5)]}
    # Valens (Bozdoğan) Su Kemeri: OSM maps the surviving bridge as two sliver areas (split by Atatürk Bulvarı's
    # crossing); centrelines resampled every 2 m with the terrain under each point (the profile is built from them)
    els = load('sa_valens')
    lines = [wall_line(find(els, i)) for i in ('w23276526', 'w440782193')]
    # the two ways leave a ≈130 m gap; 595 + 189 + 132 m ≈ the published 921 m of surviving bridge, so the gap is
    # missing OSM, not a missing aqueduct: bridge it with the straight segment between the nearest ends
    ends = [(i, j) for i in (0, -1) for j in (0, -1)]
    i, j = min(ends, key=lambda e: math.dist(lines[0][e[0]], lines[1][e[1]]))
    if math.dist(lines[0][i], lines[1][j]) < 200:
        lines.append([lines[0][i], lines[1][j]])
    o = centroid([p for L in lines for p in L])
    S['valens'] = {'name': 'Valens Su Kemeri', 'origin': rnd(o), 'heading': 0.0,
                   'lines': [line_pts(dem, o, resample(L, 2.0)) for L in lines],
                   'osm': ['w23276526', 'w440782193'],
                   'zones': [zone_of(pts_of(find(els, i)), 2.0) for i in ('w23276526', 'w440782193')]}
    # Sirkeci Garı: the station building (OSM relation: 96 × 21 m)
    els = load('sa_sirkeci')
    k = find(els, 'r21063255')
    P = [lonlat_to_local(g['lon'], g['lat']) for g in k['rings'][0]['outer']]
    o = centroid(P)
    S['sirkeci_gari'] = {'name': 'Sirkeci Garı', 'origin': rnd(o), 'heading': 0.0, 'outline': poly_model(o, 0.0, P),
                         'g': max(1.5, ground_min(dem, P)), 'osm': ['r21063255'], 'zones': [zone_of(P, 2.0)]}
    # Ahırkapı Feneri: the tower (OSM Ø4 m way) and the keeper's house next to it
    els = load('sa_ahirkapi')
    t = find(els, 'w109169902')
    hse = find(els, 'w112174244')
    o = centroid(pts_of(t))
    S['ahirkapi_feneri'] = {'name': 'Ahırkapı Feneri', 'origin': rnd(o), 'heading': 0.0,
                            'tower': bld(dem, t, o, 0.0), 'house': bld(dem, hse, o, 0.0),
                            'osm': ['w109169902', 'w112174244'], 'zones': [zone_of(pts_of(t), 2.0), zone_of(pts_of(hse), 1.5)]}
    # Beyazıt Kulesi: OSM w639302102, height 85
    els = load('sa_beyazit')
    t = find(els, 'w639302102')
    o = centroid(pts_of(t))
    S['beyazit_kulesi'] = {'name': 'Beyazıt Kulesi', 'origin': rnd(o), 'heading': 0.0, 'tower': bld(dem, t, o, 0.0),
                           'osm': ['w639302102'], 'zones': [zone_of(pts_of(t), 2.0)]}
    return S


GROUPS = [g1_sites, g2_sites, g3_sites]


def main():
    assert REGION_ID == 'ist', 'run with GEO_REGION=ist'
    dem = dem_()
    sites = {}
    for fn in GROUPS:
        sites.update(fn(dem))
    for k, v in sites.items():
        print(f"{k:20s} origin ({v['origin']['x']:.0f}, {v['origin']['z']:.0f}) osm {len(v['osm'])}")
    json.dump({'note': 'tools/geo/landmarks_ist_sil_a.py (OSM © OpenStreetMap contributors, ODbL; ground: game terrain)',
               'sites': sites}, open(OUT, 'w'), indent=1)
    # shared with the A-group mosques (mosques_a_layout.py): update only these ids, keep the other entries
    ex = json.load(open(EXCL)) if os.path.exists(EXCL) else {
        'version': 1, 'note': 'A-group landmarks (?lm=a): NOT applied to the live city; merge into landmarks-exclude.json '
        'when these models go live. Same schema as landmarks-exclude.json.', 'landmarks': {}}
    for k, v in sites.items():
        ex['landmarks'][k] = {'name': v['name'], 'osmIds': v['osm'], 'zones': v['zones']}
    ex['osmIds'] = sorted({i for v in ex['landmarks'].values() for i in v['osmIds']})
    json.dump(ex, open(EXCL, 'w'), indent=1)
    print('wrote', OUT, EXCL)


if __name__ == '__main__':
    main()
