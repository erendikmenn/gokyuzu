"""Nine mapped jetties along the Özdere shore. The harbours have their own quays."""
from functools import lru_cache
from math import floor, ceil, hypot

import shapely as sh
from shapely.ops import nearest_points

from details import Frame, CREAM, STONE, WOOD, METAL
from promenade import glow
from seafront import parasol
from areas import shoreline
from common import local
from survey import read

IDS = {463233030, 463233031, 656381609, 656381826, 656381827,
       656381828, 656382001, 656384472, 1323556945}
HEIGHT = 1.26
TIMBER = (.79, .64, .47)
EDGE = (.37, .27, .15)


@lru_cache(None)
def sites():
    result = {}
    for oid, _, path in read():
        if oid not in IDS:
            continue
        original = sh.Polygon([local(*p) for p in path])
        a, b = nearest_points(original, shoreline())
        if a.distance(b) > 6:
            raise ValueError(f'Check the pier alignment at {oid}')
        # A couple of surveyed landings finish just short of the beach.
        if a.distance(b) > .55:
            landing = sh.LineString([a, b]).buffer(1.08, cap_style=3)
            original = original.union(landing)
        poly = sh.orient_polygons(original.simplify(.12))
        if not poly.is_valid or poly.geom_type != 'Polygon':
            raise ValueError(f'Invalid jetty at {oid}')
        result[oid] = poly
    if set(result) != IDS:
        raise ValueError('Check the pier IDs against the current OSM release')
    return result


def obstacles():
    for shape in sites().values():
        yield dict(a=shape.representative_point().coords[0], p=list(shape.exterior.coords)[:-1],
                   h=HEIGHT, roof={'t': 'flat'})


def planks(b, shape):
    ring = list(shape.exterior.coords)[:-1]
    centre = shape.representative_point().coords[0]
    f = Frame(b, (0, 0), anchor=centre)
    f.shell(ring, HEIGHT-.41, HEIGHT, WOOD)
    b.flat_roof(ring, [], HEIGHT, f.layers[METAL], TIMBER, f.anchor, .41)
    edge = shape.exterior
    gap = 9 if b.lod else 5.23
    n = ceil(edge.length/gap)
    for i in range(n):
        p = edge.interpolate(i*edge.length/n)
        t = Frame(b, p.coords[0], anchor=centre)
        t.post(0, 0, 0, HEIGHT+.14, .39, EDGE, 4)
        if not b.lod and i%5 == 0:
            for sign in (-1, 1):
                glow(t, -.159, .159, .16*sign, HEIGHT+.14, HEIGHT+.56, sign)
                glow(t, -.159, .159, .16*sign, HEIGHT+.14, HEIGHT+.56, -sign, end=True)
            t.top(-.21, .21, -.21, .21, HEIGHT+.57, STONE)
    if b.lod:
        return
    for (x, z), (u, v) in zip(ring, ring[1:]+[ring[0]]):
        length = hypot(u-x, v-z)
        if length < .86:
            continue
        t = Frame(b, (x, z), (x-u, z-v), centre)
        t.top(-length, 0, -.14, .04, HEIGHT+.05, CREAM)
        t.panel(-length, 0, .04, HEIGHT-.09, HEIGHT+.05, CREAM)
    # Recessed plank seams and beach furniture follow the deck's long axis.
    rect = list(sh.orient_polygons(shape.minimum_rotated_rectangle, exterior_cw=True).exterior.coords)
    x, z, u, v = max([(*a, *c) for a, c in zip(rect[:2], rect[1:3])],
                      key=lambda q: hypot(q[0]-q[2], q[1]-q[3]))
    length = hypot(u-x, v-z)
    c, s = (u-x)/length, (v-z)/length
    width = sum(hypot(a[0]-b[0], a[1]-b[1]) for a, b in zip(rect[:2], rect[1:3]))-length
    t = Frame(b, (x, z), (c, s), centre)
    clear = shape.buffer(-1.7)
    for i in range(ceil(length/2.6)):
        start = i*2.6+1.3
        px, pz = x+c*start, z+s*start
        path = sh.LineString([(px, pz), (px+s*width, pz-c*width)])
        for line in sh.get_parts(shape.intersection(path)):
            if line.length < .3:
                continue
            d, e = sorted(-(a-px)*s+(b-pz)*c for a, b in [line.coords[0], line.coords[-1]])
            t.top(start-.04, start+.04, d, e, HEIGHT+.036, EDGE)
        if i%2 == 0 and not clear.is_empty:
            for j in range(2, int(width), 5):
                p = px+s*j, pz-c*j
                if sh.contains_xy(clear, *p):
                    parasol(Frame(b, p, (c, s), centre), i*37+j, 'linen', HEIGHT+.06)


def draw(b, key):
    for shape in sites().values():
        x, z = shape.centroid.coords[0]
        if key == (floor(x/1000), floor(z/1000)):
            planks(b, shape)
