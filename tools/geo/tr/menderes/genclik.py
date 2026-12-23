"""Gençlik Parkı and the nearby public football pitch at Orta Mahalle."""
from math import cos, sin, pi

from details import Frame, STONE, WHITE, CREAM, BLUE, WOOD, COPPER, METAL
from estates import frame
from konak_pier import INK, RED
from promenade import lantern, bench, flag, glow, car, palm
from seafront import parasol, TURQUOISE, CORAL, YELLOW
from strands import PARK

CELL = (-162, 332)
PITCH = frame(-161638.5, 332141, 35.7)
ROSE = (.93, .17, .36)
LEAF = (.13, .31, .076)
CLAY = (.71, .28, .14)


def local(b, u, v, site=PARK):
    return Frame(b, site.at(u, v), (site.c, site.s))


def obstacles():
    for a, b, c, d, height in [
            (27, -70, 46, -57, 6.8), (-64, -90, -38, -74, 2.7),
            (-55, -55, -46, -48, 5.24)]:
        yield dict(a=PARK.at((a+c)/2, (b+d)/2), p=PARK.rectangle(a, b, c, d),
                   h=height, roof={'t': 'flat'})


def terraces(t):
    """Five semi-circular tiers with warm inset risers and two pale stairs."""
    n = 16 if t.far else 32
    for i in range(n):
        a, b = pi+i*pi/n, pi+(i+1)*pi/n

        def p(angle, r, h):
            return r*cos(angle), r*sin(angle), h

        t.tri([(0, 0, .36), p(b, 6.6, .36), p(a, 6.6, .36)], (.89, .81, .69))
        for m in range(5):
            r = 6.6+m*1.34
            y = .36+m*.47
            facing = STONE if i in (n//4, n*3//4) else CREAM
            t.sheet([p(a, r, y+.47), p(b, r, y+.47), p(b, r+1.34, y+.47), p(a, r+1.34, y+.47)], facing)
            t.sheet([p(a, r, y), p(b, r, y), p(b, r, y+.47), p(a, r, y+.47)], (.68, .55, .36))
            if not t.far:
                t.sheet([p(a, r, y+.49), p(b, r, y+.49), p(b, r+.22, y+.49), p(a, r+.22, y+.49)], WHITE)
            for k, angle in ((0, a), (n-1, b)):
                if i == k:
                    t.sheet([p(angle, r, 0), p(angle, r+1.34, 0),
                             p(angle, r+1.34, y+.47), p(angle, r, y+.47)][::1 if k == 0 else -1], STONE)
        t.sheet([p(b, 13.3, 0), p(a, 13.3, 0), p(a, 13.3, 2.71), p(b, 13.3, 2.71)], STONE)
    t.block(-6.57, -.06, 6.57, 2.14, 0, .36, STONE)
    t.top(-6.57, 6.57, -.06, 2.14, .36, CREAM)


def pavilion(t):
    """Hipped red roof and a light canvas veranda beside the café lawn."""
    t.block(-9.41, -6.3, 9.41, 3.1, 0, 4.11, WHITE)
    t.top(-9.91, 9.91, 3.1, 6.52, 4.2, CREAM, front=3.49)
    for s in (-1, 1):
        t.tri([(s*10., -7., 4.16), (s*4., -1.6, 6.8), (s*10., 3.8, 4.16)][::s], CLAY, METAL)
        t.sheet([(-10., -1.6+s*5.4, 4.16), (10., -1.6+s*5.4, 4.16),
                 (4., -1.6, 6.8), (-4., -1.6, 6.8)][::s], CLAY, METAL)
    t.panel(-9.91, 9.91, 6.51, 3.23, 3.48, COPPER)
    for i in range(6):
        u = -9.15+i*3.66
        t.block(u-.09, 6.18, u+.09, 6.37, 0, 3.57, WOOD)
        if i < 5 and not t.far:
            t.panel(u+.2, u+3.33, 3.17, .46, 3.69, WHITE, style='glass_blue')
            t.panel(u+.17, u+3.36, -6.36, .91, 3.61, WHITE, -1, style='glass_blue')
            t.panel(u+.21, u+3.31, -6.42, 3.61, 3.79, COPPER, -1)
            glow(t, u+1.38, u+2.27, 3.2, 2.96, 3.32)
    if not t.far:
        for side in (-1, 1):
            for z in (-5.5, -2.77, -.04):
                t.panel(z, z+2.27, 9.49*side, .94, 3.49, WHITE, -side, style='glass_blue', end=True)


def slide(t):
    for u in (-3, 3):
        for side in (-1, 1):
            for a in (-1.15, 1.15):
                t.post(u+side*1.15, a, .0, 3.47, .135, TURQUOISE, 4)
        t.block(u-1.24, -1.24, u+1.24, 1.24, 1.94, 2.12, YELLOW, lid=CORAL)
        t.shell([(u+1.96*cos(k*pi/2), 1.96*sin(k*pi/2)) for k in range(4)],
                3.47, 5.23, RED if u < 0 else YELLOW,
                upper=[(u+.06*cos(k*pi/2), .06*sin(k*pi/2)) for k in range(4)])
        tint = YELLOW if u < 0 else TURQUOISE
        t.top(u-.74, u+.74, 1.22, 4.56, 2.12, tint, front=.35)
        t.top(u-.74, u+.74, 4.55, 5.72, .35, tint)
        for side in (-1, 1):
            x = u+.74*side
            t.sheet([(x, 1.22, 2.11), (x, 1.22, 2.45), (x, 4.56, .63), (x, 4.56, .32)][::side], CORAL)
    t.block(-1.86, -.91, 1.86, .91, 1.89, 2.12, TURQUOISE, lid=CORAL)
    for side in (-1, 1):
        t.panel(-1.85, 1.85, .91*side, 2.12, 2.93, COPPER, side)


def flowers(t, key):
    t.block(-4.6, -1.82, 4.6, 1.82, 0., .46, CREAM, lid=LEAF)
    if t.far:
        return
    for i in range(9):
        u = (i-4)*.93
        for side in (-1, 1):
            c = [CORAL, ROSE, YELLOW][(key+i//3+(side+1)//2)%3]
            t.post(u, .73*side, .41, .89+.13*sin(i*7.41), 1.32, LEAF, 5)
            t.post(u+.13, .72*side, .76, 1.1+.13*sin(i*7.41), .86, c, 5)


def park(b):
    terraces(local(b, -51, -76))
    pavilion(local(b, 36.5, -63.5))
    slide(local(b, -50, -52))
    flag(local(b, -33, -60), h=11.42)
    for i, (u, v) in enumerate([(-16, -72), (-15, -53), (14, -73), (14, -54)]):
        flowers(local(b, u, v), i)
    for i, u in enumerate((-97, -78, -60, -41, -22, -3, 16, 35, 54)):
        palm(local(b, u, -99), i+56, 7.87+(i%3)*.63)
    for u in (-35, -1, 25, 49):
        for v in (-88, -44):
            lantern(local(b, u, v))
    if b.lod:
        return
    for i in range(4):
        for j in range(2):
            t = local(b, 29+i*5.03, -52+j*5.41)
            parasol(t, 31+i*3+j, 'sky', table=True)
    for u in (-27, -19, -11, 0, 9, 21):
        for v in (-84, -45):
            bench(local(b, u, v))
    for i in range(4):
        car(local(b, -94+6.94*i, -104-i), 27+i)


def football(b):
    for side in (-1, 1):
        t = local(b, 27.61*side, 0, PITCH)
        for v in (-3.6, 3.6):
            t.post(0, v, 0, 2.42, .23, WHITE, 4)
        t.block(-.12, -3.67, .12, 3.67, 2.22, 2.42, WHITE, lid=WHITE)
        for end in (-1, 1):
            p = local(b, 31.3*side, 20.57*end, PITCH)
            p.post(0, 0, 0, 12.34, .26, STONE, 5)
            p.block(-1.41, -.26, 1.41, .26, 11.71, 12.91, INK, lid=WHITE)
            for sign in (-1, 1):
                glow(p, -1.29, 1.29, sign*.29, 11.81, 12.84, sign)
        if b.lod:
            continue
        for i in range(-5, 6):
            f = local(b, 5.86*i, 20.63*side, PITCH)
            f.post(0, 0, 0, 3.56, .094, COPPER, 4)
            f.block(-2.96, -.08, 2.96, .08, 3.45, 3.59, COPPER, lid=COPPER)
        for i in range(-3, 4):
            f = local(b, 31.21*side, 5.86*i, PITCH)
            f.post(0, 0, 0, 3.56, .11, BLUE, 4)


def draw(builder, key):
    if key == CELL:
        park(builder)
        football(builder)
