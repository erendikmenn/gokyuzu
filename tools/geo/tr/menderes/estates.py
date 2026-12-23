"""Turn a few parcel-shaped OSM buildings into courtyard and wing plans.

All dimensions in the local layouts are artistic estimates from visible site
plans. The survey polygon remains a hard boundary for each inferred building.
"""
from math import cos, sin, radians, pi

import shapely as sh

from strands import Axis


def frame(x, z, angle):
    return Axis(x, z, cos(radians(angle)), sin(radians(angle)))


KESRE = frame(-154545, 338481, 30)
ROYAL = frame(-165315, 330924, 34)
CACTUS = frame(-164994, 331146, 29)
CAFE = frame(-165871, 330464, 33)
BABYLON = frame(-156916, 335350, 4)
EFE = frame(-156399, 336664, 54)
YALI = frame(-165735, 330536, 34)
MARKET = frame(-160990., 332351., -33.38)
FRAMES = {456756015: KESRE, 460938292: BABYLON, 461860299: CACTUS, 461862357: ROYAL, 836102609: CAFE}


def outline(t, path):
    return [t.at(u, v) for u, v in path]


def oval(t, x, z, a, b):
    return [t.at(x+a*cos(k*pi/12), z+b*sin(k*pi/12)) for k in range(24)]


def plan(t):
    """One floor for open restaurants. Keep both pool courtyards open at Royal."""
    if t == KESRE:
        for side in (-1, 1):
            x = 25*side
            cap = [(x+12*cos(k*pi/10), -6+11*sin(k*pi/10)) for k in range(11)]
            yield 6, outline(t, [(x-12, -52), (x+12, -52)] + cap)
        yield 2, t.rectangle(-13, -39, 13, -20)
        yield 1, t.rectangle(-55, 22, -39, 43)
    elif t == ROYAL:
        # OSM includes an independent street building and three pools.
        yield 4, outline(t, [(-144, -43), (-55, -46), (-55, -27), (-125, -24),
                             (-125, 24), (-143, 25)])
        yield 4, t.rectangle(-53, -43, 17, -25)
        yield 1, t.rectangle(-44, -7, 28, 16)
        yield 3, outline(t, [(24, -39), (83, -39), (83, -23),
                             (43, -23), (43, 28), (24, 28)])
        yield 3, outline(t, [(90, -37), (135, -27), (134, 24),
                             (120, 24), (120, -15), (90, -21)])
    elif t == CACTUS:
        yield 5, outline(t, [(-44, -34), (61, -34), (61, -13), (20, -13),
                             (20, -3), (-2, -3), (-2, -13), (-44, -13)])
        yield 1, t.rectangle(46, -7, 61, 22)
    elif t == BABYLON:
        yield 3, t.rectangle(-39, -24, -25, 19)
        yield 3, t.rectangle(-21, -27, 35, -13)
        yield 3, t.rectangle(19, -7, 33, 27)
    elif t == CAFE:
        yield 1, t.rectangle(-28, -12, 1, 3)
        yield 1, t.rectangle(7, 14, 28, 26)


def buildings(oid, boundary):
    for i, (floors, path) in enumerate(plan(FRAMES[oid])):
        poly = sh.Polygon(path)
        if not boundary.contains(poly) or not poly.is_valid:
            raise ValueError(f'Check the parcel at OSM {oid}, wing {i}')
        tags = {'building': 'hotel' if floors > 1 else 'commercial', 'building:levels': str(floors)}
        yield dict(id=f'w{oid}:{i}', poly=poly, tags=tags, src='model')


def surfaces():
    for t, rect in [
            (KESRE, (-61, -55, 56, 57)), (CACTUS, (-49, -36, 61, 31)),
            (ROYAL, (-142, -41, 137, 43)), (BABYLON, (-42, -28, 39, 28)),
            (EFE, (-20, -22, 76, 56)), (YALI, (-76, -41, 65, 48))]:
        yield 'lawn', t.rectangle(*rect)
    for t, rect in [
            (KESRE, (-38, 5, 39, 37)), (KESRE, (-3, -20, 3, 57)),
            (CACTUS, (-58, -5, -10, 30)), (ROYAL, (-130, -12, -64, 37)),
            (ROYAL, (68, 7, 113, 43)), (ROYAL, (-23, 16, 8, 46)),
            (BABYLON, (-21, -9, 13, 18)), (EFE, (9, 7, 52, 64)),
            (EFE, (29, 28, 35, 68)), (EFE, (26, 64, 65, 90)), (CAFE, (-30, 4, 7, 30)),
            (MARKET, (4, 4, 88, 18.9)), (MARKET, (6, 19, 62, 28)),
            (YALI, (-67, -28, 66, 40))]:
        yield 'plaza', t.rectangle(*rect)
    for t, shape in [
            (KESRE, (-20, 21, 14, 10)), (KESRE, (20, 21, 13, 10)),
            (BABYLON, (-5, 4, 12, 6)),
            (YALI, (-39, 10, 18, 19)), (YALI, (-66, 21, 10, 7))]:
        yield 'pool', oval(t, *shape)
    yield 'pool', CACTUS.rectangle(-50, 2, -19, 22)
    # The three banked runs and the tower have one shared poolside apron.
    yield 'pool', YALI.rectangle(-14, 13, 36, 29)
