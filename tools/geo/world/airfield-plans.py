"""Build the native game's three airport extracts from local z14 OpenFreeMap tiles.
Usage: python tools/geo/world/airfield-plans.py .cache/vector/samples [.cache/more]
Input names x-y.pbf, uncompressed. Requires mapbox-vector-tile 2.3 and Shapely 2.2.
The result is a derivative database under ODbL 1.0, see NOTICE.
"""
import json
import sys
from pathlib import Path

import mapbox_vector_tile
from shapely import union_all
from shapely.affinity import translate
from shapely.geometry import box, shape, LineString
from shapely.ops import nearest_points

CENTRES = dict(LTFM=(9500, 6126), KJFK=(4834, 6164), KSFO=(2622, 6341))
EXTENT = 4096


def parts(geom, kind):
    if geom.is_empty:
        return
    if geom.geom_type == kind:
        yield geom
    for g in getattr(geom, 'geoms', ()):
        yield from parts(g, kind)


def tile(x, y):
    for arg in sys.argv[1:]:
        path = Path(arg) / f'{x}-{y}.pbf'
        if path.exists():
            return mapbox_vector_tile.decode(path.read_bytes(), default_options={'y_coord_down': True})
    raise FileNotFoundError(f'{x}-{y}.pbf')


def geometry(cx, cy):
    shapes = {key: [] for key in ('aerodrome', 'taxiway', 'apron', 'gate', 'runway', 'building')}
    # The northwest corner carries LTFM taxiways A, B9 and B10 across
    # neighbouring tiles. Dropping corner tiles severs those paths.
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            layers = tile(cx + dx, cy + dy)
            for name in ('aeroway', 'building'):
                if name not in layers:
                    continue
                assert layers[name]['extent'] == EXTENT
                for f in layers[name]['features']:
                    prop = f['properties']
                    key = prop.get('class') if name == 'aeroway' else 'building'
                    if key not in shapes:
                        continue
                    g = shape(f['geometry'])
                    if not g.is_valid:
                        g = g.buffer(0)
                    # Remove the MVT tile margin before dissolving shared seams.
                    g = g.intersection(box(0, 0, EXTENT, EXTENT))
                    if g.is_empty:
                        continue
                    g = translate(g, dx * EXTENT, dy * EXTENT)
                    shapes[key].append((g, prop))
    return shapes


def coords(line):
    return [round(n) for xy in line.coords for n in xy]


def rings(poly):
    return [coords(poly.exterior)[:-2]] + [coords(hole)[:-2] for hole in poly.interiors if len(hole.coords) > 3]


def extract(cx, cy):
    f = geometry(cx, cy)
    # Native z14 units are ~0.45 m here. Do not assign all city blocks in the
    # bounding box to the airport. Use only the main connected airfield.
    area = max(parts(union_all([g for g, p in f['aerodrome']]), 'Polygon'), key=lambda p: p.area)
    paths = [g for geom, p in f['taxiway'] for g in parts(geom, 'LineString') if area.intersects(g)]
    apron = union_all([g for g, p in f['apron'] if area.intersects(g)])
    strips = union_all([g for g, p in f['runway'] if area.intersects(g)]).buffer(95)
    clear = union_all(paths).buffer(33).union(strips)
    heights = {}
    for g, p in f['building']:
        if not area.intersects(g) or p.get('render_min_height', 0) > 5:
            continue
        h = max(4, min(105, round(p.get('render_height', 5))))
        heights.setdefault(h, []).append(g)
    solids = []
    for h, blocks in sorted(heights.items()):
        for g in parts(union_all(blocks), 'Polygon'):
            if g.area < 850 or not area.covers(g.centroid) or clear.intersects(g):
                continue
            # Missing roof heights default to one floor in the source. Estimate
            # long-span sheds and concourses from their footprint, in metres.
            height = h if h > 5 else 20 if g.area > 90000 else 13 if g.area > 10000 else 7
            solids.append([height, *rings(g.simplify(2.5))])
    # OSM gate points identify the concourse, not the aircraft stop. Infer a
    # short paint guide towards free apron space only; never place a prop or
    # a parking spawn at these estimates. Protect every taxiway and building.
    occupied = union_all([g for group in heights.values() for g in group])
    open_area = apron.difference(occupied).difference(clear).buffer(-15)
    targets = open_area.buffer(-22)
    markers = []
    for gate, _ in f['gate']:
        if targets.is_empty or not area.covers(gate):
            continue
        _, target = nearest_points(gate, targets)
        size = target.distance(gate)
        if not 3 < size < 190:
            continue
        dx, dy = (target.x - gate.x) / size, (target.y - gate.y) / size
        start = (target.x - dx * 16, target.y - dy * 16)
        for width in (108, 82, 55):
            line = LineString([start, (start[0] + dx * width, start[1] + dy * width)])
            if open_area.covers(line) and all(other.distance(line) > 50 for other in markers):
                markers.append(line)
                break
    return dict(tile=[cx, cy], boundary=coords(area.exterior.simplify(8))[:-2],
                taxi=[coords(g.simplify(1.8)) for g in paths if g.length > 3],
                apron=[rings(g.simplify(2)) for g in parts(apron, 'Polygon') if g.area > 400],
                stands=[coords(g) for g in markers], buildings=solids)


if __name__ == '__main__':
    with open('data/world/airfield-plans.js', 'w') as out:
        print('// OpenFreeMap 20261220_080001_pt · OpenMapTiles · © OpenStreetMap contributors · ODbL 1.0', file=out)
        print('// Generated by tools/geo/world/airfield-plans.py. Integer z14 tile offsets, positive Y south.', file=out)
        print('export const airfieldPlans = {', file=out)
        for code, centre in CENTRES.items():
            plan = extract(*centre)
            print(code, {k: len(v) for k, v in plan.items()})
            print('  ' + code + ': {', file=out)
            for key, values in plan.items():
                separator = ',\n      ' if values and isinstance(values[0], list) else ','
                rows = separator.join(json.dumps(v, separators=(',', ':')) for v in values)
                print('    ' + key + ': [' + rows + '],', file=out)
            print('  },', file=out)
        print('};', file=out)
