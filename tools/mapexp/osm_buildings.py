"""Buildings (+ parts) of one region from Overpass, cached in .cache/mapexp/osm_<name>_buildings.json.
usage: .venv/bin/python tools/mapexp/osm_buildings.py v2   (© OpenStreetMap contributors, ODbL)"""
import json, sys, time
import requests
from regions import CACHE, bbox_lonlat

name = sys.argv[1]
out = CACHE / f'osm_{name}_buildings.json'
s, w, n, e = bbox_lonlat(name, pad=60)
q = f'[out:json][timeout:180];(way["building"]({s},{w},{n},{e});relation["building"]["type"="multipolygon"]({s},{w},{n},{e}););out geom;'
for attempt in range(4):
    r = requests.post('https://overpass-api.de/api/interpreter', data={'data': q}, headers={'User-Agent': 'gokyuzu-mapexp-prototype'}, timeout=300)
    if r.status_code == 200: break
    print('overpass', r.status_code); time.sleep(20 * (attempt + 1))
r.raise_for_status()
out.write_text(r.text)
print(len(r.json()['elements']), 'buildings', round(len(r.content) / 1e6, 1), 'MB')
