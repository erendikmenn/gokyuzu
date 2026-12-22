"""One pass over the Turkey and Cyprus OSM extracts: everything the airfield builder needs around each field.

    python tools/geo/tr/airfields_osm.py [--radius 7000]

Reads the public OurAirports table for the field centres (ICAO codes LT??, plus LCEN and LCGK) and writes one
Overpass-like file per field to TR_AIRFIELDS (default <shared cache>/airfields/osm/airports_<icao>.json): ways with
geometry, multipolygons as relations with member rings, and aeroway nodes. No user data and no personal tags.
Source: OpenStreetMap contributors, ODbL 1.0 (Geofabrik extracts turkey-latest and cyprus-latest).
"""
import argparse
import csv
import json
import math
import os
import re
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[3]
SHARED = Path(os.environ.get('TR_SHARED', ROOT.parents[1] / 'ortak/veri'))
OUT = Path(os.environ.get('TR_AIRFIELDS', SHARED / 'airfields'))
KEYS = ('aeroway', 'building', 'building:part', 'man_made', 'military', 'barrier', 'highway', 'amenity', 'landuse',
        'natural', 'railway', 'parking')
KEEP = set(KEYS) | {'ref', 'name', 'name:tr', 'name:en', 'official_name', 'icao', 'iata', 'height', 'building:levels', 'roof:shape',
                    'surface', 'width', 'length', 'lit', 'ele', 'min_height', 'layer', 'runway', 'disused', 'abandoned', 'access',
                    'aerodrome', 'aerodrome:type', 'holding_position:type', 'tower:type', 'lanes', 'oneway', 'bridge', 'tunnel',
                    'wikidata', 'start_date', 'water', 'embankment', 'location', 'service', 'disused:aeroway', 'razed:aeroway',
                    'abandoned:aeroway', 'landmark'}
TAGGED = set(KEYS) | {'disused:aeroway', 'abandoned:aeroway', 'razed:aeroway'}
HIGHWAYS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'motorway_link',
            'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'living_street'}


def fields():
    with (SHARED / 'ourairports/airports.csv').open(encoding='utf8') as f:
        for a in csv.DictReader(f):
            if (re.fullmatch(r'LT[A-FX][A-Z]', a['ident']) or a['ident'] in ('LCEN', 'LCGK', 'TR-0004', 'TR-0028', 'CY-0092')) \
                    and a['type'] not in ('heliport', 'balloonport', 'seaplane_base'):
                yield a['ident'], float(a['latitude_deg']), float(a['longitude_deg'])


def wanted(tags):
    if 'highway' in tags:
        return tags['highway'] in HIGHWAYS or 'building' in tags or 'aeroway' in tags
    if 'natural' in tags:
        return tags['natural'] in ('water', 'coastline')
    if 'barrier' in tags:
        return tags['barrier'] in ('fence', 'wall')
    if 'landuse' in tags:
        return tags['landuse'] in ('military', 'aerodrome', 'reservoir') or len(tags.keys() & set(KEYS)) > 1
    if 'amenity' in tags:
        return tags['amenity'] in ('parking', 'fire_station', 'fuel', 'place_of_worship') or 'building' in tags
    if 'railway' in tags:
        return tags['railway'] in ('rail', 'station', 'light_rail', 'subway')
    return True


def rings(lines):
    """Closed rings from the member ways of a multipolygon, joined at their shared end points."""
    left, out = [list(l) for l in lines if len(l) > 1], []
    while left:
        ring = left.pop()
        while ring[0] != ring[-1]:
            k = next((i for i, l in enumerate(left) if ring[-1] in (l[0], l[-1])), None)
            if k is None:
                break
            l = left.pop(k)
            ring += l[1:] if l[0] == ring[-1] else l[-2::-1]
        if ring[0] == ring[-1] and len(ring) > 3:
            out.append(ring)
    return out


def survey(name, radius):
    """One reading of an extract. A way is dropped on its first node, before anything is built from it."""
    src = sorted((SHARED / 'osm').glob(name + '-*.osm.pbf'))[-1]
    boxes, cells = [], {}
    for icao, lat, lon in fields():
        dy = radius / 111000
        dx = dy / math.cos(math.radians(lat))
        boxes.append((icao, lat - dy, lat + dy, lon - dx, lon + dx))
        for i in range(math.floor((lat - dy) * 10), math.floor((lat + dy) * 10) + 1):
            for j in range(math.floor((lon - dx) * 10), math.floor((lon + dx) * 10) + 1):
                cells.setdefault(i * 10000 + j, []).append(boxes[-1])
    rows = {b[0]: [] for b in boxes}

    def near(lon, lat):
        return [b[0] for b in cells.get(math.floor(lat * 10) * 10000 + math.floor(lon * 10), ()) if b[1] <= lat <= b[2] and b[3] <= lon <= b[4]]

    # multipolygons first: their outlines are often untagged ways
    shapes, member = [], {}
    for r in osmium.FileProcessor(str(src), osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter(*KEYS)):
        tags = {t.k: t.v for t in r.tags if t.k in KEEP or t.k == 'type'}
        if tags.pop('type', '') == 'multipolygon' and wanted(tags):
            parts = [(m.ref, m.role) for m in r.members if m.type == 'w']
            shapes.append((r.id, tags, parts))
            for ref, _ in parts:
                member[ref] = None
    print(name, len(shapes), 'multipolygons', flush=True)
    only = osmium.filter.KeyFilter('aeroway', 'man_made').enable_for(osmium.osm.NODE)
    count = 0
    for o in osmium.FileProcessor(str(src), osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(only):
        if o.is_node():
            for icao in near(o.lon, o.lat):
                rows[icao].append(dict(type='node', id=o.id, tags={t.k: t.v for t in o.tags if t.k in KEEP}, lon=round(o.lon, 7), lat=round(o.lat, 7)))
            continue
        count += 1
        if count % 2000000 == 0:
            print(name, count // 1000000, 'M ways', flush=True)
        nodes = o.nodes
        at = nodes[0].location
        if not at.valid() or math.floor(at.lat * 10) * 10000 + math.floor(at.lon * 10) not in cells:
            continue
        pts = None
        if o.id in member:
            pts = [(round(n.location.lon, 7), round(n.location.lat, 7)) for n in nodes if n.location.valid()]
            member[o.id] = pts
        tags = {t.k: t.v for t in o.tags if t.k in KEEP}
        if not tags or not tags.keys() & TAGGED or not wanted(tags):
            continue
        pts = pts or [(round(n.location.lon, 7), round(n.location.lat, 7)) for n in nodes if n.location.valid()]
        if len(pts) < 2:
            continue
        for icao in set(near(*pts[0])) | set(near(*pts[len(pts) // 2])) | set(near(*pts[-1])):
            rows[icao].append(dict(type='way', id=o.id, tags=tags, geometry=[dict(lon=x, lat=y) for x, y in pts]))
    for rid, tags, parts in shapes:
        found = {role: rings([member[ref] for ref, r in parts if (r == 'inner') == (role == 'inner') and member[ref]]) for role in ('outer', 'inner')}
        if not found['outer']:
            continue
        for icao in near(*found['outer'][0][0]):
            rows[icao].append(dict(type='relation', id=rid, tags=tags, members=[
                dict(type='way', role=role, geometry=[dict(lon=x, lat=y) for x, y in ring]) for role in ('outer', 'inner') for ring in found[role]]))
    (OUT / 'osm').mkdir(parents=True, exist_ok=True)
    done = 0
    for icao, elements in rows.items():
        if elements:
            done += 1
            target = OUT / 'osm' / f'airports_{icao.lower()}.json'
            target.with_suffix('.new').write_text(json.dumps(dict(elements=elements), ensure_ascii=False, separators=(',', ':')), encoding='utf8')
            target.with_suffix('.new').replace(target)
    print(name, src.name, done, 'fields', sum(map(len, rows.values())), 'elements', flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--radius', type=float, default=7000)
    ap.add_argument('--extract', choices=('turkey', 'cyprus'))
    args = ap.parse_args()
    for name in [args.extract] if args.extract else ['cyprus', 'turkey']:
        survey(name, args.radius)


if __name__ == '__main__':
    main()
