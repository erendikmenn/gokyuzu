"""Outlines and ground of the well known buildings of İstanbul that had no model (docs/map/istanbul-denetim.md).

Reads the footprints by OSM id from the Geofabrik extract (.cache/osm/istanbul.osm.pbf, see landmarks_ist_pbf.py) and the
ground from the game's own terrain (terrain_hz_sampler.HzDem). Writes
  blender/landmarks_ist/layout_hundred.json      per site: origin, outlines in the model frame (+X east, +Y north), ground
                                                 min / median / 98th percentile / max per outline (m MSL)
  data/ist/landmarks-exclude-hundred.json        zones where the generic city buildings are dropped (city_patch_ist.py)
Blender: blender/landmarks_ist/hundred.py (heights, colours and their sources are there).
Usage: SERVE_BASE=http://localhost:<dev server>/ .cache/venv/bin/python tools/geo/landmarks_ist_hundred.py [--read]
       (--read: read the extract again, about a minute; otherwise .cache/osm/hundred.json)
"""
import json
import math
import os
import sys

import numpy as np

os.environ.setdefault('GEO_REGION', 'ist')
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'mapexp')]
from geo import ROOT  # noqa: E402

PBF, CACHE = os.path.join(ROOT, '.cache', 'osm', 'istanbul.osm.pbf'), os.path.join(ROOT, '.cache', 'osm', 'hundred.json')
# id: (name, {role: OSM id or ids}); the first role gives the origin; roles in ZONE clear the generic buildings
SITES = {
    'tupras_stadi': ('Tüpraş Stadyumu', {'outer': 'r6554433', 'pitch': 'w440559216', 'old': 'w489743779'}),
    'saracoglu': ('Şükrü Saracoğlu Stadyumu', {'outer': 'r1735806', 'pitch': 'w128542335', 'shop': 'w236464871', 'tv': 'w1200157506'}),
    'rams_park': ('RAMS Park', {'outer': 'w342828509', 'pitch': 'w342816591'}),
    'olimpiyat': ('Atatürk Olimpiyat Stadyumu', {'outer': 'w121462312', 'pitch': 'w35875785', 'track': 'r8815829', 'west': 'w35875788', 'east': 'w35875800', 'back': 'w121462316'}),
    'fatih_terim': ('Başakşehir Fatih Terim Stadyumu', {'outer': 'r11834405', 'pitch': 'w866913605'}),
    'ulker_arena': ('Ülker Spor ve Etkinlik Salonu', {'outer': 'w616526115'}),
    'sinan_erdem': ('Sinan Erdem Spor Salonu', {'outer': 'w325726729', 'roof': 'w325726727', 'side1': 'w325730125', 'side2': 'w325730126'}),
    'akm': ('Atatürk Kültür Merkezi', {'outer': 'w1033333873'}),
    'taksim_camii': ('Taksim Camii', {'outer': 'w865322627', 'mid': 'w1088140589', 'end1': 'w1088140590', 'end2': 'w1088140591'}),
    'marmara_otel': ('The Marmara Taksim', {'outer': 'w224500905', 'p1': 'w1091727057', 'p2': 'w1091727058'}),
    'intercontinental': ('InterContinental', {'outer': 'w224412493'}),
    'hilton': ('Hilton Bosphorus', {'outer': 'w26970154', 'block': 'w954985851', 'hall': 'w178215800'}),
    'tarabya_oteli': ('Büyük Tarabya Oteli', {'outer': 'w1246030788', 'low': 'w1279185139'}),
}
NO_ZONE = {'pitch', 'track'}
# metres round the first outline that are open ground in the game's own satellite ground: small footprints stood there as
# apartment blocks (Overture footprints without a height)
CLEAR = {'olimpiyat': 120, 'fatih_terim': 60, 'sinan_erdem': 40}


def read(ids):
    import osmium
    from regions import to_local
    out, F = {}, osmium.filter.KeyFilter('building', 'building:part', 'leisure', 'historic', 'man_made', 'amenity')
    for o in osmium.FileProcessor(PBF).with_locations().with_areas(F).with_filter(F):
        if o.is_area():
            k = ('w' if o.from_way() else 'r') + str(o.orig_id())
            if k in ids:
                rings = [[to_local(n.lon, n.lat) for n in r] for r in o.outer_rings()]
                out[k] = {'p': [[round(float(a), 2), round(float(b), 2)] for a, b in max(rings, key=len)], 't': dict(o.tags)}
    return out


def main():
    from shapely.geometry import Point, Polygon
    from terrain_hz_sampler import HzDem
    ids = {i for _, R in SITES.values() for v in R.values() for i in ([v] if isinstance(v, str) else v)}
    osm = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
    if '--read' in sys.argv or ids - set(osm):
        osm = read(ids)
        json.dump(osm, open(CACHE, 'w'), ensure_ascii=False)
    if ids - set(osm):
        raise SystemExit(f'not in the extract: {sorted(ids - set(osm))}')
    dem, sites, zones = HzDem(), {}, {}
    for sid, (name, R) in SITES.items():
        P0 = Polygon(osm[next(iter(R.values()))]['p'])
        ox, oz = round(P0.centroid.x, 1), round(P0.centroid.y, 1)
        s = {'name': name, 'origin': {'x': ox, 'z': oz}, 'poly': {}, 'g': {}}
        for role, i in R.items():
            P = Polygon(osm[i]['p'])
            step = max(4.0, math.sqrt(P.area) / 25)
            x0, z0, x1, z1 = P.bounds
            G = [dem.local(x, z) for x in np.arange(x0, x1, step) for z in np.arange(z0, z1, step) if P.contains(Point(x, z))]
            s['poly'][role] = [[round(x - ox, 2), round(oz - z, 2)] for x, z in osm[i]['p'][:-1]]
            s['g'][role] = [round(float(v), 1) for v in np.percentile(G, [0, 50, 98, 100])]
        sites[sid] = s
        Z = [i for r, i in R.items() if r not in NO_ZONE]
        zones[sid] = {'name': name, 'osmIds': Z, 'zones': [[[round(x, 1), round(z, 1)] for x, z in Polygon(osm[i]['p']).buffer(CLEAR.get(sid, 1.5) if i == Z[0] else 1.5).simplify(0.8).exterior.coords[:-1]] for i in Z]}
        print(f'{sid:18s} {ox:9.1f} {oz:9.1f}  ground', s['g'])
    json.dump({'source': 'tools/geo/landmarks_ist_hundred.py', 'sites': sites}, open(os.path.join(ROOT, 'blender', 'landmarks_ist', 'layout_hundred.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'version': 1, 'note': 'Written by tools/geo/landmarks_ist_hundred.py; applied to the shipped tiles by city_patch_ist.py.', 'landmarks': zones},
              open(os.path.join(ROOT, 'data', 'ist', 'landmarks-exclude-hundred.json'), 'w'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
