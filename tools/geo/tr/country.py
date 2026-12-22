"""Whole-country OSM survey: borders, coast, inland water, places, peaks. One pass per extract, results in TR_CACHE/osm.

  python tools/geo/tr/country.py <turkey.osm.pbf> <cyprus.osm.pbf>

Writes pickles of plain (tags, WKB) records in lon / lat. Only the listed tags are kept.
"""
import pickle
import sys
from pathlib import Path

import osmium
from osmium.filter import KeyFilter

from common import CACHE

KEEP = ('name', 'name:tr', 'name:en', 'place', 'population', 'natural', 'water', 'waterway', 'landuse', 'intermittent', 'salt',
        'admin_level', 'boundary', 'ISO3166-2', 'ISO3166-1', 'ele', 'capital', 'ref', 'is_in', 'aeroway', 'icao', 'iata', 'wikidata')
PLACES = {'city', 'town', 'island', 'archipelago', 'islet', 'state', 'region', 'peninsula', 'sea', 'ocean', 'village', 'suburb'}
NODES = {'peak', 'volcano', 'bay', 'strait', 'cape', 'saddle', 'mountain_range'}


def tags(o):
    return {k: o.tags[k] for k in KEEP if k in o.tags}


def scan(path):
    wkb = osmium.geom.WKBFactory()
    nodes, lines, areas = [], [], []
    keys = KeyFilter('natural', 'water', 'waterway', 'landuse', 'boundary', 'place', 'aeroway')
    reader = osmium.FileProcessor(str(path)).with_locations().with_areas(KeyFilter('natural', 'water', 'boundary', 'landuse', 'place', 'aeroway')).with_filter(keys)
    for o in reader:
        t = o.tags
        if o.is_node():
            if (t.get('place') in PLACES and t.get('name')) or (t.get('natural') in NODES and t.get('name')):
                nodes.append((tags(o), (o.location.lon, o.location.lat)))
        elif o.is_way():
            if t.get('natural') == 'coastline' or t.get('waterway') in ('river', 'dam', 'canal'):
                try:
                    lines.append((tags(o), wkb.create_linestring(o)))
                except (RuntimeError, osmium.InvalidLocationError):
                    pass
        elif o.is_area():
            admin = t.get('boundary') == 'administrative' and t.get('admin_level') in ('2', '3', '4')
            wet = t.get('natural') in ('water', 'bay', 'wetland') or t.get('landuse') == 'reservoir'
            land = t.get('place') in ('island', 'islet', 'archipelago')
            if admin or wet or land or t.get('aeroway') == 'aerodrome':
                try:
                    areas.append(({**tags(o), 'id': ('w' if o.from_way() else 'r')+str(o.orig_id())}, wkb.create_multipolygon(o)))
                except (RuntimeError, osmium.InvalidLocationError):
                    pass
    return dict(nodes=nodes, lines=lines, areas=areas)


def main():
    out = CACHE/'osm'
    out.mkdir(parents=True, exist_ok=True)
    for path in map(Path, sys.argv[1:]):
        name = path.name.split('-')[0]
        data = scan(path)
        with (out/f'{name}.pickle').open('wb') as f:
            pickle.dump(data, f)
        print(name, {k: len(v) for k, v in data.items()}, flush=True)


if __name__ == '__main__':
    main()
