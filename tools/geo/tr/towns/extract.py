"""One pass over the country extracts: the tagged ways and multipolygons around every town of data/tr/towns.json.

Source: © OpenStreetMap contributors, ODbL 1.0 (Geofabrik's Turkey and Cyprus extracts). TR_OSM = the folder with both
files.  extract.py [town ids]: default all; towns of an id list are read again, the others stay.
Unlike ../osm.py this keeps multipolygon relations (large buildings with courtyards are often mapped that way) and
the tags that tell an underground station from a roof, a castle wall from a fence and a stadium from an office.
Towers, chimneys, cranes, minarets and flagpoles mapped as points come along as rows with one point.
Rows of <cache>/towns/<id>.jsonl.gz: [osm id, tags, outer ring or line, [inner rings]] in lon/lat.
"""
from collections import Counter, defaultdict
import gzip
import json
import os
from pathlib import Path
import sys

import osmium

from townlib import CACHE, TOWNS, degrees

SOURCE = Path(os.environ.get('TR_OSM', Path.home() / 'Documents/ChatGPT/Projeler/gokyuzu/.claude/ortak/veri/osm'))
MAIN = ('building', 'highway', 'landuse', 'natural', 'railway', 'leisure', 'amenity', 'waterway', 'man_made', 'historic',
        'barrier', 'tourism', 'attraction', 'aeroway', 'building:part')
POINTS = ('tower', 'chimney', 'lighthouse', 'crane', 'mast', 'flagpole', 'minaret', 'silo', 'storage_tank', 'water_tower')
AREAS = ('building', 'landuse', 'natural', 'leisure', 'amenity', 'historic', 'man_made', 'tourism', 'railway', 'water',
         'building:part')
KEEP = {*MAIN, 'name', 'height', 'min_height', 'est_height', 'building:levels', 'building:min_level', 'building:part',
        'building:colour', 'building:material', 'roof:shape', 'roof:colour', 'roof:height', 'roof:levels', 'layer', 'level',
        'location', 'covered', 'tunnel', 'bridge', 'lanes', 'width', 'oneway', 'surface', 'religion', 'sport', 'water',
        'castle_type', 'wall', 'tower:type', 'defensive_works', 'ref', 'wikidata', 'construction', 'junction', 'public_transport', 'shop', 'office'}
STEP = .02                                          # degrees per cell of the lookup grid


def cells(keys):
    grid = defaultdict(list)
    for key in keys:
        town = TOWNS[key]
        s, w, n, e = degrees(town)
        for i in range(int(w // STEP), int(e // STEP) + 1):
            for j in range(int(s // STEP), int(n // STEP) + 1):
                grid[i, j].append((key, s, w, n, e))
    return dict(grid)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    keys = sys.argv[1:] or list(TOWNS)
    grid = cells(keys)
    out = {k: gzip.open(CACHE / f'{k}.jsonl.gz.part', 'wt', compresslevel=2, encoding='utf8') for k in keys}
    stats = Counter()

    def store(oid, tags, pts, holes=()):
        lon, lat = pts[0]
        row = None
        for key, s, w, n, e in grid.get((int(lon // STEP), int(lat // STEP)), ()):
            if s <= lat <= n and w <= lon <= e:
                row = row or json.dumps([oid, tags, pts, holes], ensure_ascii=False, separators=(',', ':')) + '\n'
                out[key].write(row)
                stats[key] += 1

    def keep(o):
        return {t.k: t.v for t in o.tags if t.k in KEEP}

    for name in sorted(p.name for p in SOURCE.glob('*.osm.pbf')):
        files = osmium.FileProcessor(str(SOURCE / name)).with_areas(osmium.filter.KeyFilter(*AREAS)) \
            .with_filter(osmium.filter.EntityFilter(osmium.osm.NODE | osmium.osm.WAY | osmium.osm.AREA)) \
            .with_filter(osmium.filter.KeyFilter(*MAIN))
        for o in files:
            if o.is_node():
                if o.tags.get('man_made') in POINTS and (int(o.lon // STEP), int(o.lat // STEP)) in grid:
                    store(f'n{o.id}', keep(o), [(round(o.lon, 7), round(o.lat, 7))])
                continue
            if o.is_area():
                if o.from_way():                    # the closed way itself comes along as a way
                    continue
                for ring in o.outer_rings():
                    pts = [(round(p.lon, 7), round(p.lat, 7)) for p in ring if p.location.valid()]
                    if len(pts) > 3 and (int(pts[0][0] // STEP), int(pts[0][1] // STEP)) in grid:
                        holes = [[(round(p.lon, 7), round(p.lat, 7)) for p in r] for r in o.inner_rings(ring)]
                        store(f'r{o.orig_id()}', keep(o), pts, holes)
                continue
            first = o.nodes[0].location if len(o.nodes) > 1 else None
            if first is None or not first.valid() or (int(first.lon // STEP), int(first.lat // STEP)) not in grid:
                continue
            store(f'w{o.id}', keep(o), [(round(n.lon, 7), round(n.lat, 7)) for n in o.nodes if n.location.valid()])
        print(name, sum(stats.values()), 'rows', flush=True)
    for key, f in out.items():
        f.close()
        (CACHE / f'{key}.jsonl.gz.part').replace(CACHE / f'{key}.jsonl.gz')
    print({k: stats[k] for k in keys})


def read(key):
    with gzip.open(CACHE / f'{key}.jsonl.gz', 'rt', encoding='utf8') as f:
        for line in f:
            yield json.loads(line)


if __name__ == '__main__':
    main()
