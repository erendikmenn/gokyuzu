"""Build the regional game's runway table and airport layouts.

Runway geometry and aircraft stands from the city OSM extracts, threshold heights
from the public LTAC/LTBJ DHMİ aerodrome charts. The inherited İstanbul fields
share the exact same local metre frame. Differences from official charts are
intentional in the game, including simplified taxiway widths and lighting.
"""
from collections import defaultdict
import csv
import json
import math
import os
import sys

from pyproj import Geod
from shapely.geometry import LineString, Polygon

from common import CACHE, DATA, OUT, ROOT, local, dump
import cigli

# Orientation of the pavement in the local grid. Keep all strips north/south ordered
# before assigning designators, since the OSM way direction varies between fragments.
AIRPORTS = {
    'LTAC': {'name': 'Ankara Esenboğa', 'elevation': 3158, 'tower': 1197440451,
             'ends': {'03R/21L': (3088, 3157), '03C/21C': (3099, 3126), '03L/21R': (3104, 3124)}},
    'LTBJ': {'name': 'İzmir Adnan Menderes', 'elevation': 410, 'tower': 739787797,
             'ends': {'16L/34R': (410, 364), '16R/34L': (410, 364)}},
}
WGS = Geod(ellps='WGS84')


def metres(ft):
    return round(ft * 0.3048, 2)


def airport(icao, info, records):
    by_ref = defaultdict(list)
    elements = json.loads((CACHE / f'airports_{icao.lower()}.json').read_text())['elements']
    for element in elements:
        tags = element['tags']
        if tags.get('aeroway') == 'runway' and tags.get('ref') in info['ends']:
            by_ref[tags['ref']].append(element)
    strips = []
    for ref, levels in info['ends'].items():
        rows = by_ref[ref]
        tags = rows[0]['tags']
        ends = [pt for row in rows for pt in (row['geometry'][0], row['geometry'][-1])]
        ends.sort(key=lambda p: p['lat'], reverse=icao == 'LTBJ')
        coords = [(p['lon'], p['lat']) for p in (ends[0], ends[-1])]
        a, b = [local(*p) for p in coords]
        length = math.dist(a, b)
        check = records.get((icao, ref.split('/')[0]))
        if check and abs(length - metres(float(check['length_ft']))) > 70:
            raise ValueError(f'Review {icao} {ref} length and designators before republishing')
        headings = []
        for i, ident in enumerate(ref.split('/')):
            (x, z), (u, v) = (a, b) if i == 0 else (b, a)
            course = math.degrees(math.atan2(u-x, z-v)) % 360
            geo = WGS.inv(*coords[i], *coords[1-i])[0] % 360
            headings.append(dict(ident=ident, x=round(x, 2), z=round(z, 2), headingTrue=round(course, 3),
                                 headingGeo=round(geo, 3), elevation=metres(levels[i])))
        strips.append(dict(id=ref, width=float(tags['width']), length=round(length, 2),
                           surface=tags['surface'], elevation=metres(max(levels)),
                           center=dict(x=round((a[0]+b[0])/2, 2), z=round((a[1]+b[1])/2, 2)), ends=headings))
    centre = {k: round(sum(strip['center'][k] for strip in strips)/len(strips), 1) for k in ('x', 'z')}
    return dict(icao=icao, name=info['name'], elevation=metres(info['elevation']), military=False,
                center=centre, runways=strips)


def write_runways():
    with (CACHE / 'runways.csv').open(encoding='utf8') as f:
        rows = {(r['airport_ident'], r['le_ident']): r for r in csv.DictReader(f) if r['airport_ident'] in AIRPORTS}
    inherited = json.loads((ROOT / 'data/ist/runways.json').read_text())
    fields = inherited['airports'] + [airport(code, info, rows) for code, info in AIRPORTS.items()]
    fields.append(cigli.field())
    result = dict(note='Game coordinates. Çiğli is fictional. İstanbul fields from data/ist, regional surveys © OpenStreetMap '
                       'contributors, ODbL 1.0. Heights adapted from DHMİ LTAC/LTBJ ADC. Not for navigation.',
                  magneticDeclination=inherited['magneticDeclination'], airports=fields)
    (DATA / 'runways.json').write_text(json.dumps(result, ensure_ascii=False, indent=1) + '\n', encoding='utf8')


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


def layouts():
    os.environ['GEO_REGION'] = 'tr'
    sys.path.insert(0, str(ROOT / 'tools/geo'))
    import airports_build as airport_tools

    out = OUT / 'airports'
    tmp = out / '_cache/raw'
    tmp.mkdir(parents=True, exist_ok=True)
    excluded = {}
    manifest = {'airports': [], 'tex': 'assets/sf/airports/tex/', 'props': 'assets/sf/airports/props.glb',
                'lods': {}, 'buildings': {}}
    for field in airport_tools.RUNWAYS['airports']:
        icao = field['icao']
        key = icao.lower()
        manifest['airports'].append(key)
        manifest['buildings'][key] = key + '_buildings.glb'
        if icao not in AIRPORTS and icao != cigli.ID:
            # The runtime resolves these through the İstanbul pack (including shared KTX2 textures).
            continue
        if icao == cigli.ID:
            apt = cigli.layout(airport_tools)
        else:
            name = f'airports_{key}.json'
            terminal_stands(CACHE / name, tmp / name, icao)
            cfg = dict(marking='P', leading_zero=True, taxi_width=23.0, taxilane_width=16.0, radius=4300,
                       ends=airport_tools.all_ends(icao, als='ALSF2', papi='L', tdz=True))
            apt = airport_tools.ist_airport(icao, cfg, field['name']+' kulesi', AIRPORTS[icao]['tower'])
            fixed_corridors(apt)
            airport_tools.add_windsocks(apt, [r['ends'][0]['ident'] for r in field['runways']])
        apt.export()
        polygons = airport_tools.polys_of(apt.structures_zone.simplify(3))
        excluded[icao] = {'osmIds': sorted(set(apt.exclude_ids)),
                          'zones': [[[round(x, 1), round(z, 1)] for x, z in p.exterior.coords] for p in polygons]}
    dump(out / 'exclusions.json', {'airports': excluded})
    dump(out / 'manifest.json', manifest)


if __name__ == '__main__':
    write_runways()
    layouts()
