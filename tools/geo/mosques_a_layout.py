"""İstanbul A-group mosques: frames and outlines from the OSM footprints (offline cut-outs, tools/geo/mosques_a_pbf.py).

Writes blender/landmarks_ist/layout_mosques_a.json (tracked, read by blender/landmarks_ist/mosques_a.py), a file of its
own so the shared layout.json is untouched until the mosques join the live set. Per mosque:
  origin {x, z}   local m: centre of the main dome (see below)      heading   rad, 0 = grid north, clockwise; model +Y
  outline         model-frame outer ring of the OSM mosque polygon   court     model-frame courtyard (inner ring), if any
  ext             [x0, x1, y0, y1] of the outline (model frame)      towers    OSM man_made=tower nodes (minarets) inside
  osm, zones      ids and buffered footprint, also merged into data/ist/landmarks-exclude-a.json (?lm=a city sink)
Frame: the axis is the length-weighted dominant edge direction of the outline (mod 90°); of its four directions the one
nearest the qibla (≈151.6° true ≈ 150.3° on the UTM 35N grid here) is +Y. Real qiblas deviate ±10°, so the qibla only
picks the direction. Dome centre: with a courtyard (inner ring) the hall spans from the courtyard's qibla edge + the
portico depth to the qibla end of the outline; without one, the outline's box centre; plus per-mosque offsets (`ADJ`,
model frame m, from the published plan: entrance pavilions, apses, tabhane wings).
Usage:  GEO_REGION=ist .venv/bin/python tools/geo/mosques_a_layout.py
Source: © OpenStreetMap contributors (ODbL).
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from geo import DATA_DIR, ROOT, REGION_ID, lonlat_to_local  # noqa: E402
from landmarks_ist_layout import centroid, heading_of, to_model, osm_id, zone_of  # noqa: E402

RAW = os.path.join(DATA_DIR, '_cache', 'raw', 'osm_landmarks')
OUT = os.path.join(ROOT, 'blender', 'landmarks_ist', 'layout_mosques_a.json')
EXCL = os.path.join(DATA_DIR, 'landmarks-exclude-a.json')
# model-frame rects (relative to the dome-centre origin) of parts built outside the OSM outline (mosques_a.py)
ANNEX = {'nuruosmaniye': [(-32.0, -15.0), (-16.0, -15.0), (-16.0, 15.0), (-32.0, 15.0)]}   # hünkâr kasrı + ramp
QIBLA_GRID = 150.3

# id -> (name, cut-out, OSM mosque element, portico depth in front of the hall (m), (dx, dy) dome offset in the model frame)
MOSQUES = {
    'fatih_camii': ('Fatih Camii', 'ma_fatih', 'r1661399', 8.0, (0.0, 0.0)),
    'yavuz_selim': ('Yavuz Sultan Selim Camii', 'ma_yavuz_selim', 'r7328115', 7.0, (0.0, 0.0)),
    'sehzade': ('Şehzade Camii', 'ma_sehzade', 'r7656706', 8.0, (0.0, 0.0)),
    'bayezid': ('Bayezid Camii', 'ma_bayezid', 'r12342892', 7.0, (0.0, 0.0)),
    'nuruosmaniye': ('Nuruosmaniye Camii', 'ma_nuruosmaniye', 'r18161438', 7.0, (0.0, 0.0)),
    'laleli': ('Laleli Camii', 'ma_laleli', 'r7328116', 6.0, (0.0, 0.0)),
    # offsets: Edirnekapı — the OSM polygon includes the terrace beyond the ≈30 m deep hall; Ortaköy / Dolmabahçe /
    # Nusretiye / Kılıç Ali Paşa — the hall sits at the qibla end behind the entrance pavilions / porticoes (half the
    # published hall depth in from the qibla wall); Mihrimah Üsküdar — between its two OSM minaret nodes, hall behind them
    'mihrimah_edirnekapi': ('Mihrimah Sultan Camii (Edirnekapı)', 'ma_mihrimah_edirnekapi', 'r7318379', 7.0, (0.0, -14.3)),
    'ortakoy_camii': ('Ortaköy (Büyük Mecidiye) Camii', 'ma_ortakoy', 'w498861735', 0.0, (0.0, 9.7)),
    'dolmabahce_camii': ('Dolmabahçe (Bezm-i Âlem Valide Sultan) Camii', 'ma_dolmabahce_camii', 'w498861874', 0.0, (0.0, 7.75)),
    'nusretiye': ('Nusretiye Camii', 'ma_nusretiye', 'w498861882', 0.0, (-5.0, 0.6)),
    'kilic_ali_pasa': ('Kılıç Ali Paşa Camii', 'ma_kilic_ali_pasa', 'w165574748', 0.0, (1.5, 4.5)),
    'mihrimah_uskudar': ('Mihrimah Sultan Camii (Üsküdar)', 'ma_mihrimah_uskudar', 'w333931123', 0.0, (-0.9, 11.5)),
    'yeni_valide': ('Yeni Valide Camii', 'ma_yeni_valide', 'r7321116', 6.0, (0.0, 0.0)),
}


def rings_of(e):
    L = lambda g: [lonlat_to_local(p['lon'], p['lat']) for p in g]  # noqa: E731
    if e['type'] == 'way':
        return L(e['geometry']), []
    r = max(e['rings'], key=lambda r: len(r['outer']))
    return L(r['outer']), [L(i) for i in r['inner']]


def open_ring(P):
    return P[:-1] if len(P) > 2 and P[0] == P[-1] else P


def dominant_axis(P):
    """Length-weighted mean edge direction mod 90° (deg, grid bearing of one of the four axis directions)."""
    P = open_ring(P)
    s = c = 0.0
    for i in range(len(P)):
        (x0, z0), (x1, z1) = P[i], P[(i + 1) % len(P)]
        L = math.hypot(x1 - x0, z1 - z0)
        a = math.degrees(heading_of(x1 - x0, z1 - z0)) % 90.0
        s += L * math.sin(math.radians(a * 4))
        c += L * math.cos(math.radians(a * 4))
    return (math.degrees(math.atan2(s, c)) / 4) % 90.0


def main():
    assert REGION_ID == 'ist', 'run with GEO_REGION=ist'
    sites = {}
    for lid, (name, cut, oid, pw, (adx, ady)) in MOSQUES.items():
        els = json.load(open(os.path.join(RAW, f'{cut}.json')))['elements']
        e = next(x for x in els if osm_id(x) == oid)
        outer, inner = rings_of(e)
        outer = open_ring(outer)
        a = dominant_axis(outer)
        cands = [(a + 90 * k) % 360 for k in range(4)]
        hd = min(cands, key=lambda b: abs((b - QIBLA_GRID + 180) % 360 - 180))
        h = math.radians(hd)
        c0 = centroid(outer)
        M = np.array([to_model(c0, h, x, z) for x, z in outer])
        x0, x1, y0, y1 = M[:, 0].min(), M[:, 0].max(), M[:, 1].min(), M[:, 1].max()
        court = None
        if inner:
            C = np.array([to_model(c0, h, x, z) for x, z in open_ring(max(inner, key=len))])
            court = C
            cx = (C[:, 0].min() + C[:, 0].max()) / 2
            hy0 = C[:, 1].max() + pw
            oy = (hy0 + y1) / 2
            ox = cx
        else:
            ox, oy = (x0 + x1) / 2, (y0 + y1) / 2
        ox, oy = ox + adx, oy + ady
        # model -> world for the new origin
        o = (c0[0] + ox * math.cos(h) + oy * math.sin(h), c0[1] + ox * math.sin(h) - oy * math.cos(h))
        rel = lambda pts: [[round(float(X - ox), 2), round(float(Y - oy), 2)] for X, Y in pts]  # noqa: E731
        outline = rel(M)
        towers = []
        for n in els:
            if n['type'] == 'node' and n.get('tags', {}).get('man_made') == 'tower':
                X, Y = to_model(c0, h, *lonlat_to_local(n['lon'], n['lat']))
                if x0 - 3 <= X <= x1 + 3 and y0 - 3 <= Y <= y1 + 3:
                    towers.append([round(float(X - ox), 2), round(float(Y - oy), 2), osm_id(n)])
        ids = [oid] + [t[2] for t in towers]
        zones = [zone_of(outer, 3.0)]
        annex = ANNEX.get(lid)
        if annex:                       # modelled parts outside the OSM outline: their own zone (model rect -> world)
            zones.append([[round(o[0] + X * math.cos(h) + Y * math.sin(h), 1), round(o[1] + X * math.sin(h) - Y * math.cos(h), 1)]
                          for X, Y in annex])
        sites[lid] = {'name': name, 'origin': {'x': round(o[0], 2), 'z': round(o[1], 2)}, 'heading': round(h, 6),
                      'headingDeg': round(hd, 1), 'outline': outline,
                      'ext': [round(float(x0 - ox), 2), round(float(x1 - ox), 2), round(float(y0 - oy), 2), round(float(y1 - oy), 2)],
                      'court': rel(court) if court is not None else None, 'towers': towers, 'osm': ids,
                      'annex': annex, 'zones': zones}
        cs = ''
        if court is not None:
            cs = f" court x {court[:, 0].min() - ox:.1f}..{court[:, 0].max() - ox:.1f} y {court[:, 1].min() - oy:.1f}..{court[:, 1].max() - oy:.1f}"
        print(f"{lid:20s} heading {hd:6.1f}° ext x {x0 - ox:6.1f}..{x1 - ox:5.1f} y {y0 - oy:6.1f}..{y1 - oy:5.1f}{cs} towers {[t[:2] for t in towers]}")
    json.dump({'note': 'A-group mosques (tools/geo/mosques_a_layout.py, OSM © OpenStreetMap contributors, ODbL).',
               'sites': sites}, open(OUT, 'w'), indent=1)
    print('wrote', OUT)
    # ?lm=a city exclusions (shared with the other A-group landmarks): update only the mosque entries
    ex = json.load(open(EXCL)) if os.path.exists(EXCL) else {
        'version': 1, 'note': 'A-group landmarks (?lm=a): NOT applied to the live city; merge into landmarks-exclude.json '
        'when these models go live. Same schema as landmarks-exclude.json.', 'landmarks': {}}
    for lid, v in sites.items():
        ex['landmarks'][lid] = {'name': v['name'], 'osmIds': v['osm'], 'zones': v['zones']}
    ex['osmIds'] = sorted({i for v in ex['landmarks'].values() for i in v['osmIds']})
    json.dump(ex, open(EXCL, 'w'), indent=1)
    print('wrote', EXCL, f"({len(ex['landmarks'])} landmarks)")


if __name__ == '__main__':
    main()
