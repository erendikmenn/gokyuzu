"""One streaming pass over Geofabrik's Turkey extract for the two city surveys.

Source: © OpenStreetMap contributors, ODbL 1.0. Download turkey-latest.osm.pbf
from https://download.geofabrik.de/europe/turkey.html, or reuse the İstanbul input.
Writes compact lines of tagged ways (latitude/longitude) to the private build cache.
"""
from collections import Counter
import gzip
import json
import os
from pathlib import Path

import osmium

from common import CACHE, ROOT, SURVEYS, dump

AIRFIELDS = {
    'ank': ('ltac', 40.094, 32.95, 40.165, 33.06),
    'izm': ('ltbj', 38.25, 27.10, 38.33, 27.20),
}
TAGS = {'aeroway', 'building', 'building:part', 'highway', 'landuse', 'natural', 'railway',
        'leisure', 'amenity', 'waterway', 'man_made'}
KEEP = TAGS | {'ref', 'height', 'building:levels', 'roof:shape', 'roof:colour', 'building:colour',
               'surface', 'lanes', 'water', 'tunnel', 'bridge', 'width', 'tower:type', 'min_height',
               'runway', 'construction', 'disused', 'aerodrome', 'railway:track_ref'}


def read(name):
    with gzip.open(CACHE / f'{name}.jsonl.gz', 'rt', encoding='utf8') as f:
        for line in f:
            yield json.loads(line)


def extract():
    CACHE.mkdir(exist_ok=True, parents=True)
    src = Path(os.environ.get('TR_PBF', ROOT / 'data/ist/_cache/raw/osm/turkey-latest.osm.pbf'))
    reader = osmium.io.Reader(str(src))
    print('Source date', reader.header().get('osmosis_replication_timestamp'))
    reader.close()
    fs = {k: gzip.open(CACHE / f'{k}.jsonl.gz.part', 'wt', compresslevel=2, encoding='utf8') for k in SURVEYS}
    airports = {v[0]: [] for v in AIRFIELDS.values()}
    stats = {k: Counter() for k in SURVEYS}
    ways = (osmium.FileProcessor(str(src)).with_locations()
            .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
            .with_filter(osmium.filter.KeyFilter(*sorted(TAGS))))
    for way in ways:
        if len(way.nodes) < 2 or not way.nodes[0].location.valid():
            continue
        lon, lat = way.nodes[0].lon, way.nodes[0].lat
        for k, (s, w, n, e) in SURVEYS.items():
            if s <= lat <= n and w <= lon <= e:
                break
        else:
            continue
        pts = [(nd.lon, nd.lat) for nd in way.nodes if nd.location.valid()]
        if len(pts) < 2:
            continue
        tags = {t.k: t.v for t in way.tags if t.k in KEEP}
        row = [way.id, tags, pts]
        fs[k].write(json.dumps(row, ensure_ascii=False, separators=(',', ':')) + '\n')
        stats[k].update(tags.keys() & TAGS)
        icao, s, w, n, e = AIRFIELDS[k]
        if s <= lat <= n and w <= lon <= e and tags.keys() & {'aeroway', 'building', 'man_made', 'building:part'}:
            airports[icao].append(dict(id=way.id, type='way', tags=tags,
                                       geometry=[{'lon': x, 'lat': y} for x, y in pts]))
    for key, f in fs.items():
        f.close()
        path = CACHE / f'{key}.jsonl.gz'
        path.with_suffix('.gz.part').replace(path)
        print(key, stats[key])
    for icao, ways in airports.items():
        dump(CACHE / f'airports_{icao}.json', {'elements': ways})
        print(icao, len(ways), 'ways')


if __name__ == '__main__':
    extract()
