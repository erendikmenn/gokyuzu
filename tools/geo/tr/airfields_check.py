"""Second opinion on the published runways: every strip of data/tr/airfields.json against its OpenStreetMap centre line.

    python tools/geo/tr/airfields_check.py      # -> <shared>/airfields/osm-denetim.json and a table

cross: distance of the mapped line from the published end (m, + right), along: how far the mapped pavement reaches past the
published end (m, + longer), turn: difference of direction (deg). Also counts what the map knows about each field.
"""
import json
import math
from collections import Counter

from pyproj import Geod

from airfields_aip import OUT as FIELDS
from common import DATA

WGS = Geod(ellps='WGS84')
FILES = {'LTFL': 'tr-0028'}


def flat(origin, p):
    az, _, d = WGS.inv(*origin, *p)
    return d * math.sin(math.radians(az)), d * math.cos(math.radians(az))


def compare(runway, ways):
    a, b = [(e['lon'], e['lat']) for e in runway['ends']]
    bx, by = flat(a, b)
    length = math.hypot(bx, by)
    ux, uy = bx / length, by / length
    st = lambda p: (p[0] * ux + p[1] * uy, p[0] * uy - p[1] * ux)
    hits = []
    for w in ways:
        pts = [st(flat(a, (g['lon'], g['lat']))) for g in (w['geometry'][0], w['geometry'][-1])]
        (s0, t0), (s1, t1) = pts
        turn = math.degrees(math.atan2(t1 - t0, s1 - s0))
        turn = (turn + 90) % 180 - 90
        if abs(turn) < 3 and abs(t0 + t1) / 2 < 60 and max(s0, s1) > 0 and min(s0, s1) < length:
            hits += [p + (w,) for p in pts]
    if not hits:
        return None
    hits.sort(key=lambda h: h[0])
    lo, hi = hits[0], hits[-1]
    slope = (hi[1] - lo[1]) / (hi[0] - lo[0])
    at = lambda s: lo[1] + slope * (s - lo[0])
    tags = lo[2]['tags']
    return dict(cross=[round(at(0), 1), round(at(length), 1)], along=[round(-lo[0], 1), round(hi[0] - length, 1)], turn=round(math.degrees(math.atan(slope)), 2),
                ref=tags.get('ref'), width=tags.get('width'), surface=tags.get('surface'), ways=len(hits) // 2)


def main():
    table = json.loads((DATA / 'airfields.json').read_text(encoding='utf8'))['airfields']
    out = {}
    for f in table:
        path = FIELDS / 'osm' / f'airports_{FILES.get(f["icao"], f["icao"].lower())}.json'
        el = json.loads(path.read_text(encoding='utf8'))['elements']
        ways = [e for e in el if e['type'] == 'way' and e['tags'].get('aeroway') == 'runway' and len(e['geometry']) > 1 and 'abandoned' not in e['tags'] and 'disused' not in e['tags']]
        kinds = Counter(e['tags']['aeroway'] for e in el if 'aeroway' in e['tags'])
        out[f['icao']] = dict(use=f['use'], runways={r['id']: compare(r, ways) for r in f['runways']}, osm={k: kinds[k] for k in ('taxiway', 'taxilane', 'apron', 'terminal', 'tower', 'hangar', 'parking_position', 'jet_bridge', 'holding_position', 'aerodrome')},
                              mapped=sorted({e['tags'].get('ref', '?') for e in ways}),
                              military=sorted({e['tags'][k] for e in el if e['tags'].get('aeroway') == 'aerodrome' for k in ('military', 'aerodrome:type', 'landuse') if k in e['tags']}))
    (FIELDS / 'osm-denetim.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf8')
    for k, v in out.items():
        o = v['osm']
        print(k, v['use'], ' '.join(f'{a}{b}' for a, b in (('tw', o['taxiway'] + o['taxilane']), ('ap', o['apron']), ('te', o['terminal']), ('to', o['tower']), ('ha', o['hangar']), ('pp', o['parking_position']), ('jb', o['jet_bridge']), ('ho', o['holding_position']), ('ad', o['aerodrome']))), v['military'] or '')
        for i, r in v['runways'].items():
            if r is None:
                print('    ', i, 'YOK; haritada', v['mapped'])
            elif max(map(abs, r['cross'])) > 6 or max(map(abs, r['along'])) > 40 or r['ref'] != i:
                print('    ', i, r)


if __name__ == '__main__':
    main()
