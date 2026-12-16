"""Small coastal street furniture using the same packed city material."""
from math import cos, sin, pi
import random

from details import WHITE, CREAM, STONE, WOOD, BLUE, COPPER, PANEL, METAL
from konak_pier import RED, INK, rect

FRONDS = [(.12, .31, .081), (.31, .54, .16), (.125, .32, .11), (.23, .45, .14), (.36, .56, .19)]
CARS = [WHITE, (.56, .61, .61), (.8, .81, .79), (.15, .17, .21), (.81, .09, .046),
        (.14, .38, .52), (1, .6, .09), WHITE, WHITE, BLUE]


def lit_pane(t, vertices):
    """Small lit pane in the shared atlas. Seed 114 lights the warm glass cell."""
    t.builder.buf.quad(vertices,
                       [(.303, .125), (.329, .125), (.329, .17), (.303, .17)],
                       t.layers['glass_blue'], CREAM, t.anchor, 114/255)


def glow(t, a, b, v, y0, y1, sign=1, *, end=False):
    def p(x, y):
        return t.p((v, x) if end else (x, v), y)
    if sign < 0:
        a, b = b, a
    lit_pane(t, [p(a, y0), p(b, y0), p(b, y1), p(a, y1)])


def lantern(t, base=.0):
    t.post(0, 0, base, base+5.86, .17 if t.far else .135, INK, 4)
    if not t.far:
        t.post(0, 0, base, base+.76, .36, INK, 5)
    for side in (-1, 1):
        glow(t, -.31, .31, .31*side, base+5.76, base+6.36, side)
        glow(t, -.31, .31, .31*side, base+5.76, base+6.36, -side, end=True)
    t.top(-.4, .4, -.4, .4, base+6.36, INK)


def palm(t, key, height=9., base=.0):
    """Solid folded fronds remain visible after alpha-tested foliage mips thin out."""
    rng = random.Random(key)
    c = rng.uniform(-.09, .09)*height
    v = rng.uniform(-.054, .054)*height
    tip = height+base
    n = 4 if t.far else 6
    low = [(.274*cos(i*2*pi/n), .274*sin(i*2*pi/n)) for i in range(n)]
    high = [(c+x*.75, v+z*.75) for x, z in low]
    t.shell(low, base, tip, (.52, .35, .185), upper=high)
    count = 8 if t.far else 18
    for i in range(count):
        a = 2*pi*i/count+rng.uniform(-.13, .13)
        s, d = sin(a), cos(a)
        radius = min(3.8, .38*height)*rng.uniform(.8, 1.14)
        top = rng.uniform(.47, 1.42) if i%2 else rng.uniform(-.61, .35)
        width = radius*(.26 if t.far else .161)
        colour = FRONDS[(i+key) % len(FRONDS)]

        def leaf(f, lateral, y):
            return c+d*f*radius-s*lateral, v+s*f*radius+d*lateral, tip+y

        start, mid = leaf(-.02, 0, -.1), leaf(.45, 0, top+.56)
        left, right = leaf(.52, width, top+.23), leaf(.52, -width, top+.17)
        end = leaf(1., 0, top*1.91-radius*.45)
        if t.far:
            t.tri([start, left, right], colour)
            t.tri([left, end, right], colour)
        else:
            t.tri([start, left, mid], colour)
            t.tri([start, mid, right], colour)
            t.tri([left, end, mid], colour)
            t.tri([mid, end, right], colour)
            t.tri([right, left, start], FRONDS[0])
            t.tri([right, end, left], FRONDS[0])


def bench(t, base=0):
    for u in (-.86, .86):
        t.block(u-.08, -.19, u+.08, .21, base, base+.46, INK)
    t.block(-1.08, -.31, 1.08, .31, base+.4, base+.53, WOOD, lid=WOOD)
    t.block(-1.08, -.32, 1.08, -.24, base+.49, base+.92, WOOD, lid=WOOD)


def wheels(t, half_width, half_wheelbase, radius, base=0):
    """Sidewall and hub relief only on the nearest city mesh."""
    if t.far:
        return
    for side in (-1, 1):
        v = side*(half_width+.046)
        y = base+.84*radius
        for x in (-half_wheelbase, half_wheelbase):
            ring = [(x+side*radius*cos(k*pi/4), v, y+radius*sin(k*pi/4)) for k in range(8)]
            for i in range(1, 7):
                t.tri([ring[0], ring[i], ring[i+1]], INK)
            r = .43*radius
            t.panel(x-r, x+r, v+side*.04, y-r, y+r, STONE, side)


def car(t, key, base=0):
    colour = CARS[key % len(CARS)]
    h, w = 1.46+key%5*.044, .865+key%3*.036
    t.block(-1.77, -w+.11, 1.77, w-.11, base+.08, base+.3, INK)
    t.block(-2.09, -w, 2.12, w, base+.26, base+.85, colour)
    t.top(-2.09, 2.12, -w, w, base+.86, colour)
    t.shell(rect(-1.68, -w+.05, 1.23, w-.05), base+.86, base+h,
            PANEL, upper=rect(-1.13, -w+.23, .62, w-.23))
    t.top(-1.13, .62, -w+.23, w-.23, base+h+.02, colour)
    for sign in (-1, 1):
        x = sign*w*.68
        t.panel(x-.19, x+.19, -2.14, base+.55, base+.76, RED, end=True)
        t.panel(x-.19, x+.19, 2.17, base+.55, base+.76, WHITE, -1, end=True)
        t.sheet([(-.32, sign*w, base+.84), (-.2, sign*w, base+.84),
                 (-.2, sign*(w-.17), base+h), (-.32, sign*(w-.17), base+h)][::sign], colour)
    wheels(t, w, 1.39, .35, base)


def flag(t, h=9., base=0):
    t.post(0, 0, base, base+h, .19, STONE, 5)
    for side in (-1, 1):
        t.panel(0, 3.12, .065*side, h+base-2.42, h+base-.31, RED, side)
        if t.far:
            continue

        def moon(a, r, x=0.):
            return t.p((1.13+x+r*cos(a), .142*side), h+base-1.36+r*sin(a))

        for k in range(12):
            a, b = (.75+j*(2*pi-1.5)/12 for j in (k, k+1))
            points = [moon(a, .555), moon(b, .555), moon(b, .395, .116), moon(a, .395, .116)]
            t.quad(*points[::side], WHITE)
        for k in range(10):
            stars = [(1.78+(.279 if j%2 == 0 else .126)*cos(j*pi/5), side*.142,
                      h+base-1.36+(.279 if j%2 == 0 else .126)*sin(j*pi/5)) for j in (k, k+1)]
            t.tri([(1.78, side*.142, h+base-1.36), *stars[::side]], WHITE)


def stall(t, key, base=0):
    accent = (COPPER, BLUE, (.67, .15, .065), (.88, .56, .23))[key%4]
    if not t.far:
        for u in (-1.38, 1.38):
            for v in (-1., 1.):
                t.post(u, v, base, base+2.46, .106, WHITE, 4)
        t.block(-1.41, -.14, 1.41, .87, base+.16, base+.85, WOOD, lid=CREAM)
        for n in range(3):
            u = n*.91-1.29
            fruit = ((.94, .39, .035), (.44, .64, .09), (.85, .08, .04), (.37, .17, .32))
            t.block(u, .06, u+.81, .68, base+.84, base+1.09, STONE)
            t.shell(rect(u, .06, u+.81, .68), base+1.09, base+1.24, fruit[(key+n)%4],
                    upper=rect(u+.18, .21, u+.63, .55), lid=fruit[(key+n)%4])
    for k in range(4):
        a = -1.75+.875*k
        color = CREAM if k%2 == 0 else accent
        t.top(a, a+.875, -1.32, 0, base+2.51, color, METAL, front=base+3.23)
        t.top(a, a+.875, 0, 1.32, base+3.23, color, METAL, front=base+2.51)
    t.panel(-1.75, 1.75, 1.32, base+2.19, base+2.52, accent)

LETTERS = {
    'Ö': [[(1, 0), (0, 1), (0, 5), (1, 6), (3, 6), (4, 5), (4, 1), (3, 0), (1, 0)],
          [(1, 6.86), (1, 7.69)], [(3, 6.86), (3, 7.69)]],
    'Z': [[(0, 6), (4, 6), (0, 0), (4, 0)]],
    'D': [[(0, 0), (0, 6), (2.75, 6), (4, 4.75), (4, 1.25), (2.75, 0), (0, 0)]],
    'E': [[(4, 6), (0, 6), (0, 0), (4, 0)], [(0, 3), (3.4, 3)]],
    'R': [[(0, 0), (0, 6), (3, 6), (4, 5), (4, 4), (3, 3), (0, 3)], [(2, 3), (4, 0)]],
    'G': [[(4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0), (4, 0), (4, 3), (2, 3)]],
    'Ü': [[(0, 6), (0, 1), (1, 0), (3, 0), (4, 1), (4, 6)],
          [(1, 6.86), (1, 7.69)], [(3, 6.86), (3, 7.69)]],
    'M': [[(0, 0), (0, 6), (2, 2.5), (4, 6), (4, 0)]],
    'L': [[(0, 6), (0, 0), (4, 0)]],
}


def market(t, town, base=0):
    """Simple open-sided shelter behind the fishing quay."""
    d, depth, width = .223, 2.23, 8.31
    y = base+3.04
    t.top(-width, width, -depth, 0, y, COPPER, METAL, front=y+1.27)
    t.top(-width, width, 0, depth, y+1.27, COPPER, METAL, front=y)
    t.panel(-width, width, depth, y-.32, y+.06, WHITE)
    for u in (-8, -4, 0, 4, 8):
        t.block(u-.16, -2.02, u+.16, -1.75, base, y, CREAM)
        t.block(u-.16, 1.75, u+.16, 2.02, base, y, CREAM)
    if t.far:
        return
    for u in (-6, -2, 2, 6):
        t.block(u-1.6, -.06, u+1.6, .92, base+.19, base+.97, STONE, lid=WHITE)
        for k, colour in enumerate([BLUE, COPPER, (.77, .28, .08)]):
            a = u-1.51+1.03*k
            t.block(a, .13, a+.93, .85, base+.98, base+1.29, colour, lid=WHITE)
            t.block(a+.08, 1.22, a+.91, 1.89, base, base+.53, colour, lid=STONE)
        glow(t, u-.43, u+.43, .01, y-.57, y-.21)
        glow(t, u-1.53, u+1.53, depth+.05, y-.24, y-.13)
    length = (len(town)*6-2)*d
    t.block(-length*.5-.69, 1.58, length*.5+.69, 1.88, y+.31, y+2.72,
            (.023, .179, .289), lid=BLUE)
    for index, char in enumerate(town):
        offset = index*6*d-length*.5
        for part in LETTERS[char]:
            for (u, a), (v, b) in zip(part, part[1:]):
                x, h = v-u, b-a
                mag = .088/(x*x+h*h)**.5
                p, q = h*mag, -x*mag
                corners = [(u, a, 1), (v, b, 1), (v, b, -1), (u, a, -1)]
                # Dark blue edge around the white sign by day. At night this
                # becomes a thin backlit outline on the same city material.
                lit_pane(t, [t.p((offset+d*i+j*p*1.61, 1.95), y+.76+d*k+j*q*1.61)
                             for i, k, j in corners])
                t.sheet([(offset+d*i+j*p, 2.02, y+.76+d*k+j*q) for i, k, j in corners], WHITE)
