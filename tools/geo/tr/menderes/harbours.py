"""Original fishing craft and quay furniture for Gümüldür and Özdere.

Wall coordinates follow the inside of the OSM shoreline (Özdere) and separate
breakwater polygons (Gümüldür). The boats are varied, illustrative moorings.
"""
from dataclasses import dataclass
from functools import lru_cache
from math import cos, sin, pi, hypot
import random

import shapely as sh

from details import Frame, BLUE, CREAM, COPPER, PANEL, STONE
from konak_pier import WHITE, RED, WOOD, INK, rect
from shoreline import sea, harbours, OZDERE, GUMULDUR
from promenade import bench, car, lantern, glow, flag, market, palm


@dataclass(frozen=True)
class Port:
    basin: tuple
    walls: tuple
    rubble: tuple
    beacons: tuple
    seed: int


# Traverse the inner edges with the water on the positive local v side.
PORTS = {
    (-157, 336): Port(
        (-156725, 336517),
        (((-156693, 336585), (-156765, 336523)),
         ((-156761, 336518), (-156767, 336500), (-156739, 336475), (-156718, 336475),
          (-156701, 336473), (-156671, 336483)),
         ((-156668, 336492), (-156692, 336513)),
         ((-156692, 336513), (-156676, 336533), (-156647, 336533))),
        (((-156798, 336462), (-156790, 336523), (-156755, 336557), (-156686, 336613), (-156673, 336613)),),
        ((-156680, 336603), (-156684, 336514)), 1842),
    (-167, 330): Port(
        (-166373, 330137),
        (((-166418, 330126), (-166388, 330093), (-166367, 330069)),
         ((-166359, 330074), (-166328, 330097), (-166322, 330134), (-166326, 330155), (-166323, 330171)),
         ((-166323, 330171), (-166369, 330154), (-166399, 330165)),
         ((-166397, 330172), (-166366, 330163), (-166321, 330181)),
         ((-166321, 330181), (-166319, 330192), (-166321, 330220), (-166326, 330243)),
         ((-166326, 330243), (-166449, 330187))),
        (((-166327, 330248), (-166463, 330190), (-166468, 330182), (-166462, 330180), (-166448, 330187)),
         ((-166425, 330120), (-166396, 330084))),
        ((-166455, 330186), (-166416, 330119)), 5934),
}
HULLS = (BLUE, WHITE, RED, COPPER, (.22, .31, .72), WHITE, (.06, .29, .45), WHITE)
BOULDERS = ((.51, .47, .39), (.73, .68, .61), (.36, .34, .28), (.75, .72, .62), (.57, .51, .43))
OZ = (-157, 336)
SHEDS = {OZ: ((-156732, 336465), (1, 0), 'ÖZDERE'),
         (-167, 330): ((-166311, 330192), (0, 1), 'GÜMÜLDÜR')}


def segments(line):
    for (x, z), (u, v) in zip(line, line[1:]):
        length = hypot(u-x, v-z)
        yield x, z, (u-x)/length, (v-z)/length, length


@dataclass(frozen=True)
class Boat:
    x: float
    z: float
    u: float
    v: float
    length: float
    width: float
    seed: int

    def footprint(self):
        return sh.Polygon([(self.x+self.u*a-self.v*b, self.z+self.v*a+self.u*b)
                           for a, b in rect(-self.length*.5, -self.width*.5, self.length*.55, self.width*.5)])


@lru_cache(None)
def fleet(port):
    rng = random.Random(port.seed)
    boats, occupied = [], []
    water = sea()
    for wall in port.walls:
        for x, z, c, s, length in segments(wall):
            follow = 3.2
            while follow < length-2:
                large = rng.random() < .13
                span = rng.uniform(9.3, 13.4) if large else rng.uniform(5.6, 8.7)
                width = .27*span+.65
                gap = span*.5+1.3
                a, b = x+follow*c-gap*s, z+follow*s+gap*c
                r = rng.uniform(-.087, .087)
                boat = Boat(a, b, -s*cos(r)-c*sin(r), c*cos(r)-s*sin(r), span, width, rng.randrange(100000))
                poly = boat.footprint().buffer(.22, join_style=2)
                if water.contains(poly) and not any(poly.intersects(o) for o in occupied):
                    boats.append(boat)
                    occupied.append(poly)
                follow += width + rng.uniform(.84, 1.72)
    return boats


def obstacles():
    def shape(port, poly, h):
        return dict(a=port.basin, p=list(poly.exterior.coords)[:-1], h=h, roof={'t': 'flat'})
    for key, port in PORTS.items():
        (x, z), (u, v), _ = SHEDS[key]
        yield shape(port, sh.box(x-u*8.31-v*2.23, z-v*8.31-u*2.23,
                                 x+u*8.31+v*2.23, z+v*8.31+u*2.23), 6.3)
        for boat in fleet(port):
            yield shape(port, boat.footprint(), 2.23 if boat.length < 9 else 3.75)
        for x, z in port.beacons:
            yield shape(port, sh.Point(x, z).buffer(1.15, 4), 5.86)
        for polyline in port.walls + port.rubble:
            yield shape(port, sh.LineString(polyline).buffer(1.1, cap_style=2), 1.05)


def boat_mesh(builder, port, b):
    rng = random.Random(b.seed)
    f = Frame(builder, (b.x, b.z), (b.u, b.v), port.basin, rng.random())
    colour = rng.choice(HULLS)
    canopy = rng.choice([BLUE, WHITE, COPPER, CREAM, (.75, .25, .14)])
    long = b.length > 9
    a, w, h = b.length*.5, b.width*.5, 1.18 if long else .79
    line = [(-a, -w*.91), (a*.42, -w), (a*.82, -w*.60), (a, 0),
            (a*.82, w*.60), (a*.42, w), (-a, w*.91)]
    foot = [(u*.89, v*.78) for u, v in line]
    if f.far:
        f.shell(foot, 0, h, WHITE, upper=line, lid=colour)
        f.block(-a*.52, -.7*w, a*.22, .7*w, h, 2.92 if long else 1.9, PANEL, lid=canopy)
        return
    f.shell(foot, .0, h-.21, colour, upper=line)
    f.shell(line, h-.21, h, WHITE)
    for k, (u, v) in enumerate(line):
        f.tri([(0, 0, h), (u, v, h), (*line[k-1], h)], (.66, .64, .55))
    # Varnished gunwale and a recessed open stern well.
    f.top(-a*.91, -.42*a, -.68*w, .68*w, h+.028, WOOD)
    for sign in (-1, 1):
        f.panel(-.94*a, .43*a, sign*w, h-.21, h-.10, colour, sign)
        f.panel(-.86*a, .41*a, sign*w, h, h+.11, WOOD, sign)
    f.top(a*.39, a*.82, -.58*w, .58*w, h+.07, CREAM)
    f.block(-a*1.06, -.21, -a*.95, .21, .44, h+.32, INK, lid=INK)
    if long or rng.random() < .55:
        y = h+(.92 if long else .52)
        end = y+(.86 if long else .65)
        f.block(-a*.44, -w*.72, a*.31, w*.72, h, y, WHITE)
        f.block(-a*.44, -w*.72, a*.31, w*.72, y, end, PANEL, style='glass_dark')
        f.block(-a*.49, -w*.81, a*.35, w*.81, end, end+.13, WHITE)
        f.top(-a*.49, a*.35, -w*.81, w*.81, end+.14, canopy)
        for sign in (-1, 1):
            for p in (-.41*a, -.07*a, .28*a):
                f.panel(p-.067, p+.067, w*.75*sign, y, end, CREAM, sign)
            f.panel(-.071, .071, a*.34*sign, y, end, CREAM, -sign, end=True)
            f.panel(-a*.44, a*.31, w*.73*sign, y-.09, y+.04, colour, sign)
        f.post(-a*.16, 0, end+.1, end+1.35, .10, STONE, 4)
        if b.seed%3 == 0:
            glow(f, -.48*w, .48*w, -.44*a-.04, y+.18, end-.14, 1, end=True)
            for side in (-1, 1):
                glow(f, -.29*a, .14*a, w*.72*side+.04*side, y+.14, end-.14, side)
                glow(f, -a*.16-.097, -a*.16+.097, side*.09, end+1.27, end+1.45, side)
        f.panel(-a*.16, -a*.16+.68, 0, end+.82, end+1.32, RED)
        f.panel(-a*.16, -a*.16+.68, 0, end+.82, end+1.32, RED, -1)
        if long:
            f.block(-.86*a, -.6*w, -.48*a, w*.6, h+.12, y+.14, CREAM, lid=BLUE)
            f.post(-a*.79, 0, y, end+.67, .12, INK, 4)
    else:
        for u in (-.45*a, .15*a):
            for v in (-.72*w, .72*w):
                f.block(u-.035, v-.035, u+.035, v+.035, h, 2.04, STONE)
        f.top(-.55*a, .24*a, -.81*w, .81*w, 2.05, canopy)
        f.top(-.55*a, .24*a, .81*w, -.81*w, 2.03, CREAM)
        f.panel(-.55*a, .24*a, .81*w, 1.87, 2.05, canopy)
        f.panel(-.55*a, .24*a, -.81*w, 1.87, 2.05, canopy, -1)


def arm(builder, origin, path, rng):
    for x, z, c, s, length in segments(path):
        t = Frame(builder, (x, z), (c, s), origin)
        t.block(-.45, -.98, length+.4, .56, 0, 1.03, STONE, lid=CREAM)
        if t.far:
            continue
        t.panel(-.1, length+.1, .595, .1, .36, (.25, .31, .26))
        t.top(-.12, length+.12, -.68, -.55, 1.06, (.94, .65, .21))
        n = max(1, round(length/5.43))
        for k in range(n):
            u = (k+.5)*length/n
            t.block(u-.25, .48, u+.25, .81, .24, .85, INK, lid=INK)
            if k%2:
                glow(t, u-.34, u+.34, .61, .88, .99)
            if rng.random() < .75:
                t.post(u, -.07, 1, 1.35, .19, INK, 4)


def rubble(builder, origin, line, rng):
    for x, z, c, s, length in segments(line):
        t = Frame(builder, (x, z), (c, s), origin)
        t.block(-.45, -1.3, length+.4, 1.3, 0, .89, STONE, lid=STONE)
        if t.far:
            continue
        for offset, crest in [(-1.11, 1.29), (.85, 1.66), (2.72, .79)]:
            u = .08
            while u < length:
                radius = rng.uniform(.91, 1.72)
                v = offset + rng.uniform(-.43, .43)
                h = crest*rng.uniform(.79, 1.39)
                hue = rng.choice(BOULDERS)
                a = rng.random()*pi
                ring = [(u+radius*cos(a+k*2*pi/5), v+radius*sin(a+k*2*pi/5),
                         rng.uniform(.13, .51)*h) for k in range(5)]
                p = (u+.33*radius, v-.21, h)
                for k in range(5):
                    t.tri([ring[k], ring[k-1], p], hue)
                u += 1.44*radius


def beacon(builder, origin, position, colour):
    t = Frame(builder, position, anchor=origin)
    t.post(0, 0, .0, 1.85, 2.25, STONE, 8)
    t.post(0, 0, 1.8, 3.95, 1.36, WHITE, 8)
    t.post(0, 0, 3.95, 4.8, 1.36, colour, 8)
    t.post(0, 0, 4.8, 5.08, 1.68, WHITE, 8)
    t.post(0, 0, 5.08, 5.68, .86, PANEL, 8)
    t.post(0, 0, 5.68, 5.84, 1.2, colour, 8)
    for side in (-1, 1):
        glow(t, -.34, .34, .45*side, 5.15, 5.59, side)
        glow(t, -.34, .34, .45*side, 5.15, 5.59, -side, end=True)


def quays(builder, key, port):
    # Narrow structures can be smaller than the terrain vertex spacing.
    # Add a continuous stone deck to the same surveyed land polygon.
    f = Frame(builder, (0, 0), anchor=port.basin)
    for k in ((OZDERE,) if key == OZ else GUMULDUR):
        p = harbours()[k].difference(sea())
        ring = list(sh.orient_polygons(p).exterior.coords)[:-1]
        f.shell(ring, .0, .89, STONE)
        builder.flat_roof(ring, [], .89, f.layers['roof_concrete'], (.83, .8, .72), f.anchor, .5)
    pos, tangent, title = SHEDS[key]
    market(Frame(builder, pos, tangent, anchor=port.basin), title, base=.91)
    if key == OZ:
        flag(Frame(builder, (-156716, 336466), (1, .28), port.basin), h=12.2, base=.91)
        for n, (x, z) in enumerate([(-156786, 336477), (-156783, 336491), (-156782, 336506),
                                    (-156757, 336474), (-156707, 336464), (-156690, 336456)]):
            palm(Frame(builder, (x, z), anchor=port.basin), n+16, 8.6+n*.51, base=.91)
        for i in range(6):
            lantern(Frame(builder, (-156762+14*i, 336535+12*i), anchor=port.basin), .91)
        if not builder.lod:
            for i in range(6):
                car(Frame(builder, (-156773+i*3.42, 336466-i*.14), (.42, 1), port.basin), i, .91)
            for i in range(3):
                car(Frame(builder, (-156780, 336515-i*6.45), (0, 1), port.basin), i+11, .91)
            for i in range(5):
                car(Frame(builder, (-156754+i*9.27, 336547+i*8.06), (1, .87), port.basin), i+4, .91)
                bench(Frame(builder, (-156749+i*13, 336547+i*11.3), (1, .87), port.basin), .91)
    else:
        flag(Frame(builder, (-166311, 330179), (0, 1)), h=10.8)
        for n in range(7):
            palm(Frame(builder, (-166305+n*.85, 330101+n*11.1)), n+10, 8.5+n*.44)
        for i in range(7):
            lantern(Frame(builder, (-166442+i*17, 330193+i*7.64), anchor=port.basin), .91)
        if not builder.lod:
            for n in range(8):
                car(Frame(builder, (-166311, 330114+n*7.36), (.07, 1)), n+11)
            for n in range(3):
                bench(Frame(builder, (-166312, 330206+n*5), (0, 1)))


def draw(builder, key):
    port = PORTS.get(key)
    if port is None:
        return
    quays(builder, key, port)
    rng = random.Random(port.seed)
    for wall in port.walls:
        arm(builder, port.basin, wall, rng)
    for p in port.rubble:
        rubble(builder, port.basin, p, rng)
    for position, colour in zip(port.beacons, (RED, COPPER)):
        beacon(builder, port.basin, position, colour)
    for b in fleet(port):
        boat_mesh(builder, port, b)
