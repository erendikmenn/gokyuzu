"""The San Mateo–Hayward Bridge's two roadways and the power line beside it → blender/landmarks/san_mateo.json.

  python tools/geo/san_mateo_osm.py <norcal.osm.pbf>
(c) OpenStreetMap contributors, ODbL. x east, z south, metres.
"""
import json
import os
import sys

import osmium
from geo import lonlat_to_local

WAYS = {42248740: 'east', 156047241: 'west', 24294734: 'power'}
out = {}
ids = osmium.filter.IdFilter(list(WAYS))
for o in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(ids):
    if o.is_way():
        out[WAYS[o.id]] = [[round(float(v), 1) for v in lonlat_to_local(n.lon, n.lat)[:2]] for n in o.nodes]
out['west'].reverse()                                          # both from San Mateo to Hayward
out['power'] = [p for p in out['power'] if 10100 < p[0] < 19400]      # the towers in the water
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'blender', 'landmarks', 'san_mateo.json')
with open(dst + '.new', 'w') as f:
    json.dump({'note': 'tools/geo/san_mateo_osm.py. (c) OpenStreetMap contributors, ODbL', **out}, f, separators=(',', ':'))
os.replace(dst + '.new', dst)
print({k: len(v) for k, v in out.items()})
