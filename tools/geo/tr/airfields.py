"""The layouts of Ankara Esenboğa and İzmir Adnan Menderes, whose terminals are modelled by hand (terminal/, hangars/).

    python tools/geo/tr/airfields.py [LTAC LTBJ]      then: python tools/geo/tr/airfields_build.py --index

Aircraft stands and pavement from the city OSM extracts, runway ends from data/tr/runways.json (airfields_table.py). All
other fields: airfields_build.py. Differences from official charts are intentional in the game, including simplified
taxiway widths and lighting.
"""
from collections import defaultdict
import json
import math
import os
import sys

from shapely.geometry import LineString, Polygon

from common import CACHE, DATA, OUT, ROOT, local, dump

AIRPORTS = {
    'LTAC': {'name': 'Ankara Esenboğa', 'tower': 1197440451},
    'LTBJ': {'name': 'İzmir Adnan Menderes', 'tower': 739787797},
}



def terminal_stands(source, target, icao):
    """The contact lead-ins at Esenboğa are mapped as short numbered taxilanes.

    Select only the ones next to the passenger hall. The same references occur
    at other aprons. The ordinary stand builder then paints the stop bars and
    matches each jet bridge to a nose-in position.
    """
    raw = json.loads(source.read_text())
    if icao == 'LTAC':
        def points(row):
            return [local(p['lon'], p['lat']) for p in row['geometry']]
        terminal = max((Polygon(points(r)) for r in raw['elements']
                        if r['tags'].get('aeroway') == 'terminal'), key=lambda p: p.area)
        for row in raw['elements']:
            tags = row['tags']
            ref = tags.get('ref', '')
            if tags.get('aeroway') == 'taxilane' and ref.isdigit() and 1 <= int(ref) <= 20:
                lane = LineString(points(row))
                if lane.length < 115 and lane.distance(terminal) < 75:
                    tags['aeroway'] = 'parking_position'
    dump(target, raw)


def fixed_corridors(apt):
    """Both terminals map each elevated passage as a U around the fixed part
    of the bridge. Fit a centreline and leave the moving arm as its own object.
    Following the U with a telescopic cab would double back through the wall.
    """
    def midpoint(points):
        return [round(sum(c)/len(c), 2) for c in zip(*points)]

    for jb in apt.jetbridges:
        path = jb['c']
        if len(path) >= 4 and math.dist(path[0], path[-1]) < 9:
            start, end = midpoint([path[0], path[-1]]), midpoint(path[1:-1])
            if math.dist(start, end) > 15:
                jb.update(c=[start, end], fixed=True, sp=None, sh=None, occ=False, wide=False)
    served = defaultdict(list)
    roots = [j['c'][-1] for j in apt.jetbridges if j.get('fixed')]
    for jb in apt.jetbridges:
        if jb.get('sp'):
            served[tuple(jb['sp'])].append(jb)
    for stop, arms in served.items():
        if len(arms) > 1 and not arms[0]['wide']:
            # A narrow jet uses only the forward cab. Retract the spare.
            for arm in sorted(arms, key=lambda a: math.dist(stop, a['c'][-1]))[1:]:
                arm['occ'] = False
        for arm in arms:
            a, b = arm['c'][0], arm['c'][-1]
            if len(arms) == 1 and roots:
                nearest = min(roots, key=lambda p: math.dist(a, p))
                if math.dist(nearest, a) < 4:
                    a = nearest
            arm['c'] = [a, b]
    for stand in apt.stands:
        stand['jb'] = (stand['x'], stand['z']) in served


def without_neighbour(target):
    """Gaziemir (LTBK) lies in the same extract; it has a layout of its own (airfields_build.py)."""
    near = next(a for a in json.loads((DATA / 'runways.json').read_text(encoding='utf8'))['airports'] if a['icao'] == 'LTBK')
    strip = LineString([(e['x'], e['z']) for e in near['runways'][0]['ends']])
    raw = json.loads(target.read_text(encoding='utf8'))
    points = lambda r: [local(p['lon'], p['lat']) for p in r.get('geometry') or ()]
    raw['elements'] = [r for r in raw['elements'] if 'aeroway' not in r.get('tags', {}) or len(points(r)) < 2 or LineString(points(r)).centroid.distance(strip) > 700]
    dump(target, raw)


def layouts(only):
    """The two layouts and, for the index of all fields, what they keep the city away from (_cache/<icao>.report.json)."""
    os.environ['GEO_REGION'] = 'tr'
    sys.path.insert(0, str(ROOT / 'tools/geo'))
    import airports_build as airport_tools
    import airports_osm
    raw = airports_osm.RAW_OSM
    from airfields_build import Field            # (reads the national extracts)
    national, airports_osm.RAW_OSM = airports_osm.RAW_OSM, raw

    out = OUT / 'airports'
    tmp = out / '_cache/raw'
    tmp.mkdir(parents=True, exist_ok=True)
    for field in airport_tools.RUNWAYS['airports']:
        icao = field['icao']
        if icao not in AIRPORTS or only and icao not in only:
            continue
        name = f'airports_{icao.lower()}.json'
        terminal_stands(CACHE / name, tmp / name, icao)
        if icao == 'LTBJ':
            without_neighbour(tmp / name)
        cfg = dict(marking='P', leading_zero=True, taxi_width=23.0, taxilane_width=16.0, radius=4300,
                   ends=airport_tools.all_ends(icao, als='ALSF2', papi='L', tdz=True))
        apt = airport_tools.ist_airport(icao, cfg, AIRPORTS[icao]['name']+' kulesi', AIRPORTS[icao]['tower'])
        fixed_corridors(apt)
        airport_tools.add_windsocks(apt, [r['ends'][0]['ident'] for r in field['runways']])
        airports_osm.RAW_OSM = national
        site = Field(icao)
        airports_osm.RAW_OSM = raw
        site.surroundings(apt)
        apt.export()
        polygons = airport_tools.polys_of(apt.structures_zone.simplify(3))
        dump(out / f'_cache/{icao.lower()}.report.json', {'exclusions': {'osmIds': sorted(set(apt.exclude_ids)),
             'zones': [[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords] for p in polygons]}})


if __name__ == '__main__':
    layouts([a.upper() for a in sys.argv[1:]])
