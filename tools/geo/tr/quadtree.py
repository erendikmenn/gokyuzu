"""Regional streaming layout. İstanbul is a literal subtree with shared URLs."""
from collections import Counter
from itertools import combinations
from functools import lru_cache
from pathlib import Path
import json
import subprocess

from shapely import box, LineString, Point, union_all, prepare

from common import IST, ROOT, OUT, X0, Z0, SIZE, REGION, local
from rasters import FIELDS, INSETS, BASE

OLD = ROOT/'assets/ist/terrain'
TERRAIN = OUT/'terrain'
CENTRES = [local(32.849, 39.925), local(27.144, 38.430)]


def field_point(f):
    return f['center']['x'], f['center']['z']


# Only the established city survey centres define the original broad belts.
# Supplemental fields get local detail and the actual intercity paths below.
MAIN = ('LTAC', 'LTBJ')
AIRPORTS = [field_point(next(f for f in FIELDS if f['icao'] == code)) for code in MAIN]
EXTRA = [field_point(f) for f in FIELDS if f['icao'] not in MAIN]
EDGES = [LineString(c) for c in combinations([(0, 0), *CENTRES], 2)]
# Include the approaches to the three İstanbul fields, independent of the
# direction a player flies the triangle or the city they initially select.
EDGES += [LineString(c) for c in combinations([(-20500, -32000), (-13000, 8200), (29800, 11700), *AIRPORTS], 2)]
CONNECTORS = [LineString(pair) for pair in zip(AIRPORTS, CENTRES)]


@lru_cache(None)
def flight_lines():
    """Include the route actually flown, even after a turn away from the destination."""
    tool = Path(__file__).with_name('route-network.mjs')
    raw = subprocess.check_output(['node', str(tool)])
    graph = json.loads(raw)
    paths = [tuple(map(tuple, r['points'])) for r in graph['routes']]
    for h in graph['hubs']:
        paths.append((tuple(h['centre']), tuple(h['field'])))
    # Several spawns share whole cruise and approach legs. Explode into segments
    # and deduplicate them before buffering (no need to intersect the linework).
    segments = {tuple(sorted((a, b))) for path in paths
                for a, b in zip(path, path[1:]) if a != b}
    if not segments:
        raise ValueError('Empty regional route network')
    return [LineString(edge) for edge in sorted(segments)]


def flight_coverage():
    # Visibility beyond a turn on either side of the route, in game metres.
    return {level: union_all([line.buffer(pad, quad_segs=5) for line in flight_lines()])
            for level, pad in ((6, 30000), (7, 22000), (8, 10000))}


def coverage():
    r = REGION['local']
    zone = box(r['minX'], r['minZ'], r['maxX'], r['maxZ'])
    roads = union_all(EDGES)
    cities = union_all([Point(c) for c in CENTRES + AIRPORTS])
    routes = union_all(CONNECTORS)
    hubs = union_all([Point(c) for c in AIRPORTS])
    centres = union_all([Point(c) for c in CENTRES])
    shapes = {
        5: zone.buffer(72000), 6: zone.buffer(41000),
        7: union_all([roads.buffer(42000), cities.buffer(65000)]),
        8: union_all([roads.buffer(18500), cities.buffer(34000)]),
        9: union_all([routes.buffer(13200), centres.buffer(22100)]),
        10: union_all([routes.buffer(6400), centres.buffer(15900)]),
        11: union_all([routes.buffer(3800), centres.buffer(9200), hubs.buffer(5100)])
    }
    imagery = {
        6: union_all([roads.buffer(37000), cities.buffer(60000)]),
        7: routes.buffer(28000),
        8: union_all([routes.buffer(14300), centres.buffer(21800)]),
        9: union_all([routes.buffer(5900), centres.buffer(15600)]),
        10: union_all([routes.buffer(3000), centres.buffer(8600), hubs.buffer(4300)])
    }
    for centre in EXTRA:
        hub = Point(centre)
        for level, radius in [(8, 11600), (9, 8200), (10, 6400), (11, 5100)]:
            shapes[level] = shapes[level].union(hub.buffer(radius))
        for level, radius in [(7, 17000), (8, 11600), (9, 7200), (10, 4300)]:
            imagery[level] = imagery[level].union(hub.buffer(radius))
    for level, band in flight_coverage().items():
        shapes[level] = shapes[level].union(band)
        if level == 6:
            imagery[level] = imagery[level].union(band)
    for poly in [*shapes.values(), *imagery.values()]:
        prepare(poly)
    return shapes, imagery


def bounds(level, i, j):
    side = SIZE >> level
    return X0+i*side, Z0+j*side, side


def source(x, z, side):
    return next((g for g in INSETS if g.contains(x, z, side)), BASE)


def remap(level, i, j):
    return level + IST[0], i+(IST[1] << level), j+(IST[2] << level)


def inherited():
    d = json.loads((OLD/'index.json').read_text())
    if (d['rootMinX'], d['rootMinZ'], d['rootSize']) != bounds(*IST):
        raise ValueError('İstanbul no longer fits a complete subtree')
    return [[*remap(l, i, j), *fields] for l, i, j, *fields in d['nodes']]


def layout():
    levels, pictures = coverage()
    nodes = {}

    def visit(level, i, j):
        key = level, i, j
        if key == IST:
            return
        x, z, width = bounds(*key)
        square = box(x, z, x+width, z+width)
        d = 1+level
        kids = d < 5 or (d in levels and levels[d].intersects(square)
                         and (d <= 8 or source(x, z, width) != BASE))
        image = level <= 5 or (level in pictures and pictures[level].intersects(square))
        nodes[key] = (kids, image)
        if kids:
            for dz in (0, 1):
                for dx in (0, 1):
                    visit(d, i*2+dx, j*2+dz)
    visit(0, 0, 0)
    return nodes


if __name__ == '__main__':
    all_nodes = layout()
    print(len(inherited()), 'shared Istanbul tiles')
    print(len(all_nodes), 'height tiles', sorted(Counter(k[0] for k in all_nodes).items()))
    print('imagery', sorted(Counter(k[0] for k, (_, img) in all_nodes.items() if img).items()))
