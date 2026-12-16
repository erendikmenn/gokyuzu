"""Neighbourhood forecourts, the Orta produce market and local traffic."""
from collections import defaultdict
from functools import lru_cache
from math import cos, floor, pi, sin
from random import Random

import shapely as sh

from details import CREAM, STONE, WHITE, WOOD, COPPER, METAL, PANEL, Frame
from earthworks import sample
from estates import frame, MARKET
from features import catalogue
from promenade import bench, car, flag, glow, lantern, stall, wheels
from relief import G
from resorts import site_frame
from seafront import suitable, YELLOW, TURQUOISE
from strands import axis, Axis
from surface import ROOF, STREET, SERVICE, ROAD, EXPRESS, kind
from common import local
from survey import read

ORTA = frame(-160969., 332204.98, 55.9)
GUMU = frame(-164316.04, 329426.32, -15.6)
IVORY = (.96, .89, .76)
LEAF = (.19, .41, .113)
AMBER = (.96, .42, .054)
ROADS = {
    742895432, 279962004, 279962009, 742870624, 742870626,  # 29 Ekim and side streets
    242718913, 1568091330, 1568091331, 1568091332,            # Gümüldür centre
    457202484, 457198971, 184924128, 184924131, 743281644,   # Çukuraltı and Cumhuriyet
    205819539, 219803679, 219803682, 219803921               # Menderes
}


def citrus(t, key):
    rng = Random(key)
    t.post(0, 0, 0., 2.72, .254, WOOD, 5)
    for i in range(3):
        a = i*2*pi/3
        x, z = .66*cos(a), .66*sin(a)
        r = rng.uniform(1.02, 1.66)
        ring = [(x+r*cos(j*pi/3), z+r*sin(j*pi/3)) for j in range(6)]
        small = [(x+(u-x)*.57, z+(v-z)*.57) for u, v in ring]
        h = rng.uniform(2.12, 2.86)
        t.shell(small, h-.9, h, (.089, .23, .064), upper=ring)
        t.shell(ring, h, h+1.05, LEAF, upper=small, lid=LEAF)
        if not t.far:
            for j in (i*2, i*2+1):
                u, v = ring[j]
                t.post(u, v, h-.25, h+.03, .28, AMBER, 4)


def portico(t, width, depth, height):
    """Pale freestanding shade against the side facing the high street."""
    n = round(width/3.21)
    w = width*.5
    t.top(-w-.21, w+.21, -.36, depth+.32, height+.74, IVORY, METAL, front=height)
    t.panel(-w-.21, w+.21, depth+.32, height-.29, height, COPPER)
    for i in range(n+1):
        u = -.5*width+i*width/n
        t.post(u, depth, 0, height, .214, WHITE, 5)
        t.post(u, depth, 0, .76, .41, STONE, 6)
        if i < n:
            glow(t, u+1.18, u+2.01, depth-.13, height-.46, height-.27)
    t.block(-1., -.06, 1., .18, 0, 2.73, WOOD)
    t.panel(-.04, .04, .23, 0, 2.73, STONE)
    t.top(-1.63, 1.63, .12, 1.26, .25, STONE)


def landing(t):
    """Steps down the slope from the level mosque entrance to the road."""
    t.block(-7.56, -.24, 7.56, 3.68, -2.28, .12, STONE, lid=IVORY)
    if t.far:
        return
    # L0 sinks vertices below .05 m to form building skirts. Reference the
    # stair treads to the lower street so the engine retains the full flight.
    foot = GUMU.at(0, 20.18)
    stairs = site_frame(t.builder, GUMU, 0, 12.21, foot)
    low, high = sample(G.array('height'), [foot, GUMU.at(0, 0)])
    for j in range(12):
        v = 3.64+j*.243
        h = float(high-low)-.11-j*.221
        stairs.block(-6.68, v, 6.68, v+.25, 0, h, STONE, lid=IVORY)
        for side in (-1, 1):
            x = 6.89*side
            stairs.block(x-.22, v, x+.22, v+.25, 0, h+.54, CREAM, lid=STONE)
    for x in (-7.22, 7.22):
        t.block(x-.185, .17, x+.185, 3.68, .11, .93, CREAM, lid=STONE)
    for x in (-4.8, 4.8):
        bench(site_frame(t.builder, GUMU, x, 14.83, GUMU.at(0, 0)), .13)


def civic(b, r):
    name = r['site']
    if name not in ('orta', 'gumuldur'):
        return
    if name == 'orta':
        portico(site_frame(b, ORTA, -6.7, 9.88, r['a']), 15.53, 3.05, 3.52)
        flag(site_frame(b, ORTA, -13., 15.4), h=8.33)
        for i, (u, v) in enumerate([(-19, -6), (-19, 1), (-17.9, 14.), (5.52, 11.4),
                                     (9.42, 11.2), (20.68, 3), (20.32, -3)]):
            citrus(site_frame(b, ORTA, u, v), i*13)
        if not b.lod:
            bench(site_frame(b, ORTA, 2.3, 11.46))
            for i in range(6):
                t = site_frame(b, ORTA, -13+i*3.45, 14.77-i*.36)
                t.block(-1.69, -.14, 1.69, .14, 0., .59, CREAM, lid=STONE)
    else:
        gate = site_frame(b, GUMU, 0, 12.21, r['a'])
        landing(gate)
        portico(gate, 12.54, 3.28, 3.63)
        flag(site_frame(b, GUMU, 9.82, 17.), h=9.)
        for i, (u, v) in enumerate([(-10.45, 6.95), (-9.51, 11.5), (10.82, 11.), (13.79, 13.52)]):
            citrus(site_frame(b, GUMU, u, v), i*17+4)
    for x, z, radius, h in r['mq']['m']:
        t = Frame(b, (x, z), anchor=r['a'])
        for k in range(12):
            a = k*pi/6
            u, v = cos(a), sin(a)
            if k % 2 == 0:
                f = Frame(b, (x+u*1.405*radius, z+v*1.405*radius), (v, -u), r['a'])
                glow(f, -.245*radius, .245*radius, .05, h*.696, h*.708)
        if not b.lod:
            for sign in (-1, 1):
                t.circle(0, .0, h+.1, .25, YELLOW, sign)


def van(t, key):
    t.block(-2.9, -1.05, 2.9, 1.05, .0, .25, PANEL)
    t.block(-3.01, -1.12, 3.03, 1.12, .21, 2.74, IVORY)
    t.top(-3.01, 3.03, -1.12, 1.12, 2.74, WHITE)
    wheels(t, 1.12, 1.96, .46)
    for sign in (-1, 1):
        t.panel(-1., 1., sign*3.11, 1.28, 2.48, PANEL, -sign, end=True)
        t.panel(-3., 3., sign*1.17, .77, 1.06, TURQUOISE if key % 2 else AMBER, sign)
        for i in range(4):
            u = -2.84+1.45*i
            t.panel(u, u+1.28, sign*1.17, 1.33, 2.48, PANEL, sign)
        glow(t, -.96, -.57, sign*3.12, .58, .84, -sign, end=True)
        glow(t, .57, .96, sign*3.12, .58, .84, -sign, end=True)


def market_stands():
    for row in range(2):
        for n in range(17):
            if n in (4, 12) or (row == 1 and n >= 15):
                continue
            yield 9+n*4.52, 7.11+9*row, row*2, n+3*row


def market_parking():
    for i in range(9):
        yield 11+i*5.38, i % 4 == 1, i+1


def market(b):
    """Stalls laid out beside 1182 Sk., with a wide walkway between them."""
    for u, v, turn, seed in market_stands():
        stall(site_frame(b, MARKET, u, v, turn=turn), seed)
    flag(site_frame(b, MARKET, 88., 8.67), h=9.)
    for n, u in enumerate((4.1, 28., 63., 89.)):
        lantern(site_frame(b, MARKET, u, 5.1))
        if n != 3:
            citrus(site_frame(b, MARKET, u, 20.8), n*6)
    if not b.lod:
        for u, is_van, key in market_parking():
            t = site_frame(b, MARKET, u, 25.1, turn=1)
            if is_van:
                van(t, 3)
            else:
                car(t, key)


def obstacles():
    for x, z, _, _ in market_stands():
        yield dict(a=MARKET.at(x, z), p=MARKET.rectangle(x-1.75, z-1.32, x+1.75, z+1.32),
                   h=3.23, roof={'t': 'flat'})


@lru_cache(None)
def road_grade(p, direction, kind):
    """A plane through four tyre contacts. Skip sharp changes and steep banks."""
    width = 1.12 if kind == 'van' else .9
    span = 1.96 if kind == 'van' else 1.39
    corners = Axis(*p, *direction).rectangle(-span, -width, span, width)
    y = sample(road_height(), corners)
    a, b, c, d = y.tolist()
    u = (b+c-a-d)/(4*span)
    v = (c+d-a-b)/(4*width)
    twist = abs((a+c-b-d)/4)
    if abs(u) > .15 or abs(v) > .13 or twist > .074:
        return None
    return corners[int(y.argmin())], float(y.mean()-y.min()), u, v


@lru_cache(None)
def road_height():
    return G.array('height')


class Vehicle(Frame):
    def __init__(self, b, p, direction, kind):
        anchor, self.rise, self.du, self.dv = road_grade(p, direction, kind)
        super().__init__(b, p, direction, anchor)

    def p(self, point, h):
        u, v = point
        y = self.rise + h + u*self.du + v*self.dv
        return super().p(point, max(.067, y))


@lru_cache(None)
def roadsides():
    fixed = []
    for key, points, _ in catalogue()[1]:
        if key == ROOF:
            fixed.append(sh.Polygon(points))
        elif key in (STREET, SERVICE, ROAD, EXPRESS):
            fixed.append(sh.LineString(points))
    index = sh.STRtree(fixed)
    groups = defaultdict(list)
    parked = []
    for oid, tags, points in read():
        if oid not in ROADS:
            continue
        _, width = kind(tags, False)
        line = sh.LineString([local(*p) for p in points])
        rng = Random(oid)
        pos = rng.uniform(11., 28.)
        while pos < line.length-8:
            a = axis(pos, line)
            key = rng.randrange(100000)
            sign = 1 if key % 2 else -1
            vehicle = 'van' if key%12 == 1 else 'car'
            # Keep crossings clear. Move up the street a few metres if a
            # steep embankment cuts into the mapped lane.
            for offset in (0, 6., -6., 11.5):
                if not 6. < pos+offset < line.length-6:
                    continue
                lane = axis(pos+offset, line)
                loc = lane.at(0, sign*width*.247)
                direction = sign*lane.c, sign*lane.s
                p = sh.Point(loc)
                if (len(index.query(p, predicate='dwithin', distance=3.47)) == 1 and
                        road_grade(loc, direction, vehicle) and
                        all(p.distance(other) > 6.23 for other in parked)):
                    parked.append(p)
                    tile = floor(loc[0]/1000), floor(loc[1]/1000)
                    groups[tile].append((vehicle, loc, direction, key))
                    break
            base = a.at(0, sign*(width*.5+1.37))
            if suitable(base, 'lamp') and min(sh.Point(base).distance(sh.Point(*site.at(0, 0)))
                                              for site in (ORTA, GUMU)) > 30:
                tile = floor(base[0]/1000), floor(base[1]/1000)
                groups[tile].append(('lamp', base, (a.c, a.s), key))
            pos += rng.uniform(27, 49)
    return groups


def draw(b, key):
    if key == (-161, 332):
        market(b)
    if b.lod:
        return
    for name, p, direction, seed in roadsides().get(key, ()):
        if name == 'lamp':
            lantern(Frame(b, p, direction))
            continue
        t = Vehicle(b, p, direction, name)
        if name == 'van':
            van(t, seed)
        else:
            car(t, seed)
            for sign in (-1, 1):
                glow(t, .43*sign-.154, .43*sign+.154, 2.16, .58, .75, -1, end=True)


def shade():
    """Small permanent contact shadows in the finest optical tiles only."""
    yield GUMU.rectangle(-7.72, 12.21, 7.72, 18.82), 1.42
    yield ORTA.rectangle(-14.5, 9.88, 1.22, 13.17), 1.6
    for item in obstacles():
        yield item['p'], 2.65
    for u, is_van, _ in market_parking():
        a, w = (3., 1.14) if is_van else (2.1, .91)
        yield MARKET.rectangle(u-w, 25.1-a, u+w, 25.1+a), 1.
    for row in roadsides().values():
        for name, p, direction, _ in row:
            if name == 'lamp':
                continue
            a, w = (3., 1.14) if name == 'van' else (2.1, .91)
            yield Axis(*p, *direction).rectangle(-a, -w, a, w), 1.
