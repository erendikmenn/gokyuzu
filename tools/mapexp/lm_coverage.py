"""Landmark group A (docs/map/harita-v2.md "Simge yapılar"): how much 3D detail OSM already has per landmark.

usage: .venv/bin/python tools/mapexp/lm_coverage.py [--force]
Per landmark one small Overpass query (cached in .cache/v2/lm/<id>.json): the named building / area, then within 120 m
of it every building:part, minaret (man_made=minaret node or building:part=minaret way) and their height /
roof:shape / min_height tags. Writes .cache/v2/lm/coverage.json and prints a table:
  parts      building:part ways        h        parts with height (or building:levels)
  roof       parts with roof:shape     domes    parts with roof:shape=dome/onion
  minarets   minaret features          fp m²    footprint area of the main outline
This decides per landmark: parametric mosque kit from OSM parts (parts + minarets tagged), kit from the footprint and
published dimensions (footprint only), or a hand model. Read-only on the repo; © OpenStreetMap contributors (ODbL).
"""
import json
import math
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.cache/v2/lm'
ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
             'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
HEADERS = {'User-Agent': 'gokyuzu-map-pipeline/1.0', 'Accept': 'application/json'}
BB = (40.96, 28.90, 41.10, 29.08)   # south, west, north, east: Boğaz up to Anadolu Hisarı, Tarihi Yarımada, Üsküdar

# id, kind, name regex (OSM name), optional narrower bbox
A = [
    ('ortakoy_camii', 'mosque', '^(Büyük Mecidiye|Ortaköy) Camii'),
    ('nusretiye', 'mosque', '^Nusretiye Camii'),
    ('kilic_ali_pasa', 'mosque', '^Kılıç Ali Paşa Camii'),
    ('dolmabahce_camii', 'mosque', '^(Dolmabahçe|Bezm-i ?[AÂ]lem Valide Sultan) Camii'),
    ('fatih_camii', 'mosque', '^Fatih Camii'),
    ('yavuz_selim', 'mosque', '^Yavuz (Sultan )?Selim Camii'),
    ('sehzade', 'mosque', '^Şehzade (Mehmet )?Camii'),
    ('bayezid', 'mosque', '^(Bayezid|Beyazıt)( II\\.)? Camii|^Beyazıt Camii'),
    ('nuruosmaniye', 'mosque', '^Nuruosmaniye Camii'),
    ('laleli', 'mosque', '^Laleli Camii'),
    ('mihrimah_edirnekapi', 'mosque', '^Mihrimah Sultan Camii', (41.025, 28.925, 41.035, 28.945)),
    ('mihrimah_uskudar', 'mosque', '^Mihrimah Sultan Camii', (41.020, 29.010, 41.030, 29.020)),
    ('yeni_valide', 'mosque', '^Yeni Valide Camii'),
    ('beyazit_kulesi', 'tower', '^Beyazıt Kulesi'),
    ('beylerbeyi', 'palace', '^Beylerbeyi Sarayı'),
    ('ciragan', 'palace', '^Çırağan Sarayı'),
    ('kuleli', 'building', '^Kuleli'),
    ('selimiye_kislasi', 'building', '^Selimiye Kışlası'),
    ('anadolu_hisari', 'fort', '^Anadolu Hisarı'),
    ('kucuksu', 'palace', '^Küçüksu Kasrı'),
    ('aya_irini', 'church', '^Aya ?[İI]rini'),
    ('sirkeci', 'station', '^Sirkeci'),
    ('valens', 'aqueduct', '^(Bozdoğan Kemeri|Valens)'),
    ('ahirkapi_feneri', 'lighthouse', '^Ahırkapı Feneri'),
    ('fener_rum_lisesi', 'building', '^(Fener Rum|Özel Fener Rum)'),
    ('galataport', 'building', '^Galataport'),
]


def query(rx, bb):
    b = ','.join(f'{v:.4f}' for v in bb)
    return f"""[out:json][timeout:90];
(way["name"~"{rx}"]["building"]({b}); relation["name"~"{rx}"]["building"]({b});
 way["name"~"{rx}"]["man_made"]({b}); way["name"~"{rx}"]["historic"]({b}); way["name"~"{rx}"]["amenity"]({b});
 relation["name"~"{rx}"]["historic"]({b}); way["name"~"{rx}"]["tourism"]({b}); node["name"~"{rx}"]["man_made"]({b});
 way["name"~"{rx}"]["railway"]({b}); way["name"~"{rx}"]["building"="train_station"]({b});)->.a;
.a out geom tags;
(way(around.a:120)["building:part"]; node(around.a:120)["man_made"="minaret"]; way(around.a:120)["man_made"="minaret"];);
out geom tags;"""


def fetch(lid, rx, bb, force):
    p = OUT / f'{lid}.json'
    if p.exists() and not force: return json.loads(p.read_text())
    q = query(rx, bb)
    for k in range(6):
        url = ENDPOINTS[k % len(ENDPOINTS)]
        try:
            r = requests.post(url, data={'data': q}, headers=HEADERS, timeout=120)
            if r.status_code == 200:
                d = r.json(); p.write_text(json.dumps(d)); time.sleep(6); return d
            print(f'  {lid}: {url} {r.status_code}', flush=True)
        except requests.RequestException as e:
            print(f'  {lid}: {url} {type(e).__name__}', flush=True)
        time.sleep(8 * (k + 1))
    print(f'  {lid}: Overpass unavailable, skipped (re-run later: cached ones are not fetched again)', flush=True)
    return None


def area_m2(geom):
    if not geom or len(geom) < 3: return 0.0
    lat0 = geom[0]['lat']; kx = 111320 * math.cos(math.radians(lat0)); kz = 110540
    pts = [(g['lon'] * kx, g['lat'] * kz) for g in geom]
    return abs(sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(pts, pts[1:] + pts[:1]))) / 2


def summarize(d):
    els = d.get('elements', [])
    parts = [e for e in els if e['type'] == 'way' and 'building:part' in e.get('tags', {})]
    main = [e for e in els if 'building:part' not in e.get('tags', {}) and e.get('tags', {}).get('man_made') != 'minaret']
    minarets = [e for e in els if e.get('tags', {}).get('man_made') == 'minaret' or e.get('tags', {}).get('building:part') == 'minaret']
    fp = max((area_m2(e.get('geometry')) for e in main if e['type'] == 'way'), default=0.0)
    if not fp:
        for e in main:
            if e['type'] == 'relation':
                fp = max(fp, sum(area_m2(m.get('geometry')) for m in e.get('members', []) if m.get('role') == 'outer'))
    t = lambda e: e.get('tags', {})
    return {
        'found': len(main), 'names': sorted({t(e).get('name', '') for e in main})[:3], 'fp_m2': round(fp),
        'parts': len(parts), 'h': sum(1 for e in parts if 'height' in t(e) or 'building:levels' in t(e)),
        'roof': sum(1 for e in parts if 'roof:shape' in t(e)),
        'domes': sum(1 for e in parts if t(e).get('roof:shape') in ('dome', 'onion')),
        'minarets': len({e['id'] for e in minarets}),
        'height_main': next((t(e).get('height') for e in main if 'height' in t(e)), None),
    }


def main():
    force = '--force' in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    res = {}
    for row in A:
        lid, kind, rx = row[:3]
        bb = row[3] if len(row) > 3 else BB
        d = fetch(lid, rx, bb, force)
        if d is None: res[lid] = {'kind': kind, 'unavailable': True}; continue
        res[lid] = {'kind': kind, **summarize(d)}
        print(f"{lid:22s} {kind:10s} found {res[lid]['found']:2d} fp {res[lid]['fp_m2']:6d} m² parts {res[lid]['parts']:3d} "
              f"h {res[lid]['h']:3d} roof {res[lid]['roof']:3d} domes {res[lid]['domes']:3d} minarets {res[lid]['minarets']:2d}"
              f"  {res[lid]['names'][:1]}", flush=True)
    (OUT / 'coverage.json').write_text(json.dumps(res, ensure_ascii=False, indent=1))
    ok = {k: v for k, v in res.items() if not v.get('unavailable')}
    kit = [k for k, v in ok.items() if v['kind'] == 'mosque' and v['parts'] >= 5 and v['minarets']]
    fpo = [k for k, v in ok.items() if v['kind'] == 'mosque' and k not in kit]
    print('unavailable:', [k for k, v in res.items() if v.get('unavailable')])
    print(f'\nmosques with OSM parts + minarets (kit from parts): {len(kit)} {kit}')
    print(f'mosques with footprint only (kit from footprint + published dimensions): {len(fpo)} {fpo}')


if __name__ == '__main__':
    main()
