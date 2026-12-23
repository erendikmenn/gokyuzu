"""Fetch the OpenStreetMap layers of one test region from the public Overpass API (once; cached in .cache/mapexp/).

usage: .venv/bin/python tools/mapexp/osm_fetch.py core|ltfm [--force]
Roads, paths, rail, land use / leisure / natural areas, squares, cemeteries, piers, coastline and inland water.
© OpenStreetMap contributors (ODbL). Small bounding boxes only; one request per region.
"""
import json
import sys
import time

import requests

from regions import CACHE, bbox_lonlat

URL = 'https://overpass-api.de/api/interpreter'


def query(bb):
    s, w, n, e = bb
    b = f'({s:.5f},{w:.5f},{n:.5f},{e:.5f})'
    return f"""[out:json][timeout:180];
(
  way["highway"]{b};
  way["railway"~"^(rail|light_rail|tram|subway|narrow_gauge)$"]{b};
  way["landuse"]{b}; relation["landuse"]["type"="multipolygon"]{b};
  way["leisure"]{b}; relation["leisure"]["type"="multipolygon"]{b};
  way["natural"]{b}; relation["natural"]["type"="multipolygon"]{b};
  way["amenity"~"^(parking|grave_yard|school|university|hospital|place_of_worship)$"]{b};
  relation["amenity"~"^(parking|grave_yard|university|hospital)$"]["type"="multipolygon"]{b};
  way["place"="square"]{b}; way["area:highway"]{b};
  way["man_made"~"^(pier|breakwater|quay|bridge)$"]{b};
  way["aeroway"]{b};
);
out geom;"""


def main():
    name = sys.argv[1]
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f'osm_{name}.json'
    if out.exists() and '--force' not in sys.argv:
        print('cached', out)
        return
    q = query(bbox_lonlat(name))
    for attempt in range(4):
        r = requests.post(URL, data={'data': q}, headers={'User-Agent': 'gokyuzu-mapexp-prototype'}, timeout=300)
        if r.status_code == 200:
            break
        print('overpass', r.status_code, 'retry', attempt)
        time.sleep(20 * (attempt + 1))
    r.raise_for_status()
    d = r.json()
    out.write_text(json.dumps(d))
    print(name, len(d['elements']), 'elements', round(len(r.content) / 1e6, 1), 'MB ->', out)


if __name__ == '__main__':
    main()
